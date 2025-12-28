import React, { useState, useEffect } from 'react';
import { MapPin, Truck, AlertTriangle, Plus, Navigation, Activity, Wind, Droplets, Thermometer, CloudRain, Users } from 'lucide-react';

const API_URL = 'http://localhost:8000/api';
const WS_URL = 'ws://localhost:8000/ws';

// موقع الوفرة، الكويت
const DEFAULT_LOCATION = { lat: 27.06505, lng: 49.57224, address: "Al Wafra, Kuwait" };

export default function FinalControlRoom() {
  const [incidents, setIncidents] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [stats, setStats] = useState({});
  const [currentWeather, setCurrentWeather] = useState(null);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [ws, setWs] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);

  useEffect(() => {
    connectWebSocket();
    loadData();
    const interval = setInterval(loadData, 30000);
    return () => {
      clearInterval(interval);
      if (ws) ws.close();
    };
  }, []);

  const connectWebSocket = () => {
    const socket = new WebSocket(`${WS_URL}/control_room/main_${Date.now()}`);
    socket.onopen = () => setIsConnected(true);
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleWSMessage(data);
    };
    socket.onclose = () => {
      setIsConnected(false);
      setTimeout(connectWebSocket, 3000);
    };
    setWs(socket);
  };

  const handleWSMessage = (data) => {
    if (data.type === 'new_incident') {
      setIncidents(prev => [data.data, ...prev]);
    } else if (data.type === 'incident_assigned' || data.type === 'incident_completed') {
      loadData();
    }
  };

  const loadData = async () => {
    try {
      const [incidentsRes, vehiclesRes, statsRes] = await Promise.all([
        fetch(`${API_URL}/incidents`),
        fetch(`${API_URL}/vehicles`),
        fetch(`${API_URL}/dashboard/stats`)
      ]);
      setIncidents(await incidentsRes.json());
      setVehicles(await vehiclesRes.json());
      const statsData = await statsRes.json();
      setStats(statsData);
      setCurrentWeather(statsData.current_weather);
    } catch (error) {
      console.error('Error loading data:', error);
    }
  };

  const createIncident = async (data) => {
    try {
      const res = await fetch(`${API_URL}/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        await loadData();
        setShowIncidentModal(false);
      }
    } catch (error) {
      console.error('Error:', error);
    }
  };

  const addVehicle = async (data) => {
    try {
      const res = await fetch(`${API_URL}/vehicles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        await loadData();
        setShowVehicleModal(false);
      }
    } catch (error) {
      console.error('Error:', error);
    }
  };

  const assignVehicle = async (incidentId, vehicleId) => {
    try {
      const res = await fetch(`${API_URL}/incidents/${incidentId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicle_id: vehicleId })
      });
      if (res.ok) await loadData();
    } catch (error) {
      console.error('Error:', error);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="bg-gradient-to-r from-gray-800 to-gray-900 border-b-2 border-blue-500 p-4 shadow-lg">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <Activity className="w-10 h-10 text-blue-400" />
              <div>
                <h1 className="text-3xl font-bold">مركز التحكم الرئيسي</h1>
                <p className="text-sm text-gray-400">Control Room - Al Wafra, Kuwait</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 px-4 py-2 bg-gray-800 rounded-lg border border-gray-700">
                <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                <span className="text-sm">{isConnected ? 'متصل' : 'غير متصل'}</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3">
            <button
              onClick={() => setShowIncidentModal(true)}
              className="flex items-center gap-2 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg font-semibold transition shadow-lg"
            >
              <Plus className="w-5 h-5" />
              حادثة جديدة
            </button>
            <button
              onClick={() => setShowVehicleModal(true)}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg font-semibold transition shadow-lg"
            >
              <Plus className="w-5 h-5" />
              إضافة مركبة
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6">
        {/* Weather Banner */}
        {currentWeather && (
          <WeatherBanner weather={currentWeather} location={DEFAULT_LOCATION} />
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <StatsCard icon={<AlertTriangle />} title="إجمالي الحوادث" value={stats.total_incidents || 0} color="red" />
          <StatsCard icon={<Truck />} title="المركبات النشطة" value={stats.active_vehicles || 0} color="blue" />
          <StatsCard icon={<MapPin />} title="قيد الانتظار" value={stats.pending_incidents || 0} color="yellow" />
          <StatsCard icon={<Navigation />} title="قيد التنفيذ" value={stats.in_progress || 0} color="green" />
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Incidents List */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
              <AlertTriangle className="w-6 h-6 text-red-400" />
              الحوادث النشطة
            </h2>
            {incidents.length === 0 ? (
              <EmptyState icon={<AlertTriangle />} message="لا توجد حوادث حالياً" />
            ) : (
              incidents.map(inc => (
                <IncidentCard
                  key={inc.id}
                  incident={inc}
                  vehicles={vehicles}
                  onAssign={assignVehicle}
                  onSelect={() => setSelectedIncident(inc)}
                  isSelected={selectedIncident?.id === inc.id}
                />
              ))
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {/* Vehicles */}
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-400" />
                المركبات ({vehicles.length})
              </h3>
              <div className="space-y-2">
                {vehicles.map(v => (
                  <VehicleItem key={v.id} vehicle={v} />
                ))}
                {vehicles.length === 0 && (
                  <p className="text-gray-400 text-sm text-center py-4">لا توجد مركبات</p>
                )}
              </div>
            </div>

            {/* Selected Incident Details */}
            {selectedIncident && (
              <IncidentDetails incident={selectedIncident} />
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {showIncidentModal && (
        <IncidentModal onClose={() => setShowIncidentModal(false)} onCreate={createIncident} defaultLocation={DEFAULT_LOCATION} />
      )}
      {showVehicleModal && (
        <VehicleModal onClose={() => setShowVehicleModal(false)} onCreate={addVehicle} defaultLocation={DEFAULT_LOCATION} />
      )}
    </div>
  );
}

function WeatherBanner({ weather, location }) {
  if (!weather) return null;

  const { temperature, wind, humidity, fire_risk } = weather;
  const isHighRisk = fire_risk.level === 'critical' || fire_risk.level === 'high';

  return (
    <div className={`rounded-lg p-6 mb-6 border-2 ${isHighRisk ? 'bg-red-900/20 border-red-500' : 'bg-blue-900/20 border-blue-500'}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-4">
            <CloudRain className="w-8 h-8 text-blue-400" />
            <div>
              <h3 className="text-xl font-bold">الطقس الحالي - {location.address}</h3>
              <p className="text-sm text-gray-400">{new Date(weather.timestamp).toLocaleString('ar')}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <WeatherItem
              icon={<Thermometer className="w-5 h-5" />}
              label="درجة الحرارة"
              value={`${temperature.value}°C`}
              subtext={`يشعر بـ ${temperature.feels_like}°C`}
            />
            <WeatherItem
              icon={<Wind className="w-5 h-5" />}
              label="الرياح"
              value={`${wind.speed.value} كم/س`}
              subtext={`${wind.direction.text_ar} (${wind.direction.degrees}°)`}
            />
            <WeatherItem
              icon={<Droplets className="w-5 h-5" />}
              label="الرطوبة"
              value={`${humidity.value}%`}
            />
            <WeatherItem
              icon={<AlertTriangle className="w-5 h-5" />}
              label="خطر الحريق"
              value={fire_risk.index}
              subtext={fire_risk.description}
              valueColor={fire_risk.color}
            />
          </div>

          {isHighRisk && (
            <div className="mt-4 p-3 bg-red-900/30 border border-red-700 rounded">
              <p className="text-red-400 font-semibold text-sm">
                ⚠️ {fire_risk.description}
              </p>
            </div>
          )}
        </div>

        <div className="ml-4 flex items-center" style={{ transform: `rotate(${wind.direction.degrees}deg)` }}>
          <svg className="w-16 h-16 text-blue-400" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2l-8 8h5v10h6v-10h5z" />
          </svg>
        </div>
      </div>
    </div>
  );
}

function WeatherItem({ icon, label, value, subtext, valueColor }) {
  return (
    <div className="flex items-start gap-2">
      <div className="text-blue-400 mt-1">{icon}</div>
      <div>
        <p className="text-xs text-gray-400">{label}</p>
        <p className="text-lg font-bold" style={valueColor ? { color: valueColor } : {}}>{value}</p>
        {subtext && <p className="text-xs text-gray-500">{subtext}</p>}
      </div>
    </div>
  );
}

function StatsCard({ icon, title, value, color }) {
  const colors = {
    red: 'from-red-900/50 to-red-800/30 border-red-700',
    blue: 'from-blue-900/50 to-blue-800/30 border-blue-700',
    yellow: 'from-yellow-900/50 to-yellow-800/30 border-yellow-700',
    green: 'from-green-900/50 to-green-800/30 border-green-700'
  };
  return (
    <div className={`bg-gradient-to-br ${colors[color]} border rounded-lg p-4 shadow-lg`}>
      <div className="flex items-center justify-between mb-2">
        <div className="w-10 h-10 flex items-center justify-center">{icon}</div>
        <span className="text-4xl font-bold">{value}</span>
      </div>
      <p className="text-sm text-gray-300">{title}</p>
    </div>
  );
}

function IncidentCard({ incident, vehicles, onAssign, onSelect, isSelected }) {
  const statusColors = { pending: 'bg-yellow-600', assigned: 'bg-blue-600', in_progress: 'bg-green-600', resolved: 'bg-gray-600' };
  const severityColors = { critical: 'border-red-500 bg-red-900/20', high: 'border-orange-500 bg-orange-900/20', medium: 'border-yellow-500 bg-yellow-900/20', low: 'border-green-500 bg-green-900/20' };

  return (
    <div 
      onClick={onSelect}
      className={`${severityColors[incident.severity]} border-l-4 rounded-lg p-4 cursor-pointer transition ${isSelected ? 'ring-2 ring-blue-500 bg-gray-700' : 'bg-gray-800 hover:bg-gray-750'}`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-xl font-bold">{incident.title}</h3>
            <span className={`px-3 py-1 text-xs rounded-full font-semibold ${statusColors[incident.status]}`}>
              {incident.status === 'pending' ? 'قيد الانتظار' : incident.status === 'assigned' ? 'معينة' : incident.status === 'in_progress' ? 'قيد التنفيذ' : 'مكتملة'}
            </span>
          </div>
          <p className="text-gray-400 text-sm mb-2">{incident.description}</p>
          <div className="flex flex-wrap gap-3 text-sm text-gray-500">
            <span>📍 {incident.location?.address}</span>
            <span>🕐 {new Date(incident.created_at).toLocaleTimeString('ar')}</span>
            <span>📞 {incident.reporter_contact}</span>
          </div>

          {incident.weather && (
            <div className="mt-3 p-2 bg-gray-900/50 rounded flex items-center gap-4 text-sm">
              <div className="flex items-center gap-1">
                <Wind className="w-4 h-4 text-blue-400" />
                <span>{incident.weather.wind.speed.value} كم/س {incident.weather.wind.direction.text_ar}</span>
              </div>
              <div className="flex items-center gap-1">
                <Droplets className="w-4 h-4 text-blue-400" />
                <span>{incident.weather.humidity.value}%</span>
              </div>
              {(incident.weather.fire_risk.level === 'critical' || incident.weather.fire_risk.level === 'high') && (
                <div className="flex items-center gap-1 text-red-400 font-semibold">
                  <AlertTriangle className="w-4 h-4" />
                  <span>خطر: {incident.weather.fire_risk.index}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {incident.status === 'pending' && (
          <select 
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onAssign(incident.id, e.target.value)}
            className="bg-gray-700 border border-gray-600 rounded px-3 py-2 text-sm ml-4"
            defaultValue=""
          >
            <option value="" disabled>تعيين مركبة</option>
            {vehicles.filter(v => v.status === 'available').map(v => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function VehicleItem({ vehicle }) {
  const statusColors = { available: 'bg-green-600', busy: 'bg-yellow-600', offline: 'bg-gray-600', maintenance: 'bg-red-600' };
  return (
    <div className="flex items-center justify-between p-2 bg-gray-900/50 rounded">
      <div className="flex items-center gap-2">
        <Truck className="w-4 h-4 text-blue-400" />
        <div>
          <p className="text-sm font-semibold">{vehicle.name}</p>
          <p className="text-xs text-gray-400">{vehicle.type}</p>
        </div>
      </div>
      <span className={`px-2 py-1 text-xs rounded ${statusColors[vehicle.status]}`}>
        {vehicle.status === 'available' ? 'متاحة' : vehicle.status === 'busy' ? 'مشغولة' : vehicle.status === 'offline' ? 'غير متصلة' : 'صيانة'}
      </span>
    </div>
  );
}

function IncidentDetails({ incident }) {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <h3 className="text-lg font-bold mb-4">تفاصيل الحادثة</h3>
      <div className="space-y-3 text-sm">
        <DetailRow label="العنوان" value={incident.title} />
        <DetailRow label="الموقع" value={incident.location?.address} />
        <DetailRow label="المبلغ" value={incident.reporter_name} />
        <DetailRow label="التواصل" value={incident.reporter_contact} />
        <DetailRow label="الفئة" value={incident.category} />
        <DetailRow label="الخطورة" value={incident.severity} />
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="flex justify-between">
      <span className="text-gray-400">{label}:</span>
      <span className="text-white font-semibold">{value}</span>
    </div>
  );
}

function EmptyState({ icon, message }) {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-12 text-center">
      <div className="w-16 h-16 mx-auto mb-4 opacity-30">{icon}</div>
      <p className="text-gray-400">{message}</p>
    </div>
  );
}

function IncidentModal({ onClose, onCreate, defaultLocation }) {
  const [data, setData] = useState({
    title: '', description: '', category: 'fire', severity: 'high',
    location: { ...defaultLocation },
    reporter_name: '', reporter_contact: ''
  });

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold mb-4">إنشاء حادثة جديدة</h2>
        <div className="space-y-4">
          <input type="text" placeholder="العنوان *" value={data.title} onChange={(e) => setData({...data, title: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          <textarea placeholder="الوصف" value={data.description} onChange={(e) => setData({...data, description: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2 min-h-20" />
          <div className="grid grid-cols-2 gap-4">
            <select value={data.category} onChange={(e) => setData({...data, category: e.target.value})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2">
              <option value="fire">حريق</option>
              <option value="medical">طبي</option>
              <option value="accident">حادث</option>
            </select>
            <select value={data.severity} onChange={(e) => setData({...data, severity: e.target.value})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2">
              <option value="critical">حرج</option>
              <option value="high">عالي</option>
              <option value="medium">متوسط</option>
              <option value="low">منخفض</option>
            </select>
          </div>
          <input type="text" placeholder="العنوان *" value={data.location.address} onChange={(e) => setData({...data, location: {...data.location, address: e.target.value}})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          <div className="grid grid-cols-2 gap-4">
            <input type="number" step="any" placeholder="خط العرض" value={data.location.lat} onChange={(e) => setData({...data, location: {...data.location, lat: e.target.value}})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2" />
            <input type="number" step="any" placeholder="خط الطول" value={data.location.lng} onChange={(e) => setData({...data, location: {...data.location, lng: e.target.value}})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <input type="text" placeholder="اسم المبلغ" value={data.reporter_name} onChange={(e) => setData({...data, reporter_name: e.target.value})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2" />
            <input type="tel" placeholder="رقم التواصل" value={data.reporter_contact} onChange={(e) => setData({...data, reporter_contact: e.target.value})} className="bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          </div>
          <div className="flex gap-3 pt-4">
            <button onClick={() => { if(data.title) onCreate({...data, location: {...data.location, lat: parseFloat(data.location.lat), lng: parseFloat(data.location.lng)}}); }} className="flex-1 bg-red-600 hover:bg-red-700 py-3 rounded-lg font-semibold">إنشاء</button>
            <button onClick={onClose} className="px-6 bg-gray-700 hover:bg-gray-600 py-3 rounded-lg">إلغاء</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function VehicleModal({ onClose, onCreate, defaultLocation }) {
  const [data, setData] = useState({
    name: '', type: 'ambulance', driver_name: '', driver_contact: '',
    location: { ...defaultLocation }
  });

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg max-w-xl w-full p-6">
        <h2 className="text-2xl font-bold mb-4">إضافة مركبة جديدة</h2>
        <div className="space-y-4">
          <input type="text" placeholder="اسم المركبة *" value={data.name} onChange={(e) => setData({...data, name: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          <select value={data.type} onChange={(e) => setData({...data, type: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2">
            <option value="ambulance">إسعاف</option>
            <option value="fire_truck">شاحنة إطفاء</option>
            <option value="police">شرطة</option>
            <option value="rescue">إنقاذ</option>
          </select>
          <input type="text" placeholder="اسم السائق *" value={data.driver_name} onChange={(e) => setData({...data, driver_name: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          <input type="tel" placeholder="رقم السائق" value={data.driver_contact} onChange={(e) => setData({...data, driver_contact: e.target.value})} className="w-full bg-gray-700 border border-gray-600 rounded px-4 py-2" />
          <div className="flex gap-3 pt-4">
            <button onClick={() => { if(data.name && data.driver_name) onCreate(data); }} className="flex-1 bg-blue-600 hover:bg-blue-700 py-3 rounded-lg font-semibold">إضافة</button>
            <button onClick={onClose} className="px-6 bg-gray-700 hover:bg-gray-600 py-3 rounded-lg">إلغاء</button>
          </div>
        </div>
      </div>
    </div>
  );
}