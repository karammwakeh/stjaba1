"""
STJaba Final Emergency Response System API Gateway
النظام الكامل - الإصدار النهائي
الموقع: الكويت - منطقة الوفرة (27.06505, 49.57224)
"""

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Optional
from datetime import datetime
import json
import uuid
from collections import defaultdict
import math
import httpx

app = FastAPI(
    title="STJaba Emergency Response System",
    version="1.0.0",
    description="Complete emergency response system with weather integration"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ═══════════════════════════════════════════════════════════════
# Models
# ═══════════════════════════════════════════════════════════════

class Location(BaseModel):
    address: str
    lat: float
    lng: float

class Incident(BaseModel):
    id: Optional[str] = None
    title: str
    description: str
    category: str
    severity: str
    location: Location
    reporter_name: str
    reporter_contact: str
    status: str = "pending"
    assigned_vehicle_id: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

class Vehicle(BaseModel):
    id: Optional[str] = None
    name: str
    type: str
    driver_name: str
    driver_contact: str
    status: str = "available"
    location: Optional[Location] = None
    current_incident_id: Optional[str] = None
    created_at: Optional[datetime] = None

# ═══════════════════════════════════════════════════════════════
# In-Memory Storage
# ═══════════════════════════════════════════════════════════════

incidents_db = {}
vehicles_db = {}
weather_cache = {}

# Default location - الوفرة، الكويت
DEFAULT_LOCATION = {
    "lat": 27.06505,
    "lng": 49.57224,
    "address": "Al Wafra, Kuwait"
}

# ═══════════════════════════════════════════════════════════════
# WebSocket Manager
# ═══════════════════════════════════════════════════════════════

class ConnectionManager:
    def __init__(self):
        self.control_room_connections: List[WebSocket] = []
        self.vehicle_connections: Dict[str, WebSocket] = {}

    async def connect_control_room(self, websocket: WebSocket):
        await websocket.accept()
        self.control_room_connections.append(websocket)

    async def connect_vehicle(self, websocket: WebSocket, vehicle_id: str):
        await websocket.accept()
        self.vehicle_connections[vehicle_id] = websocket

    def disconnect_control_room(self, websocket: WebSocket):
        if websocket in self.control_room_connections:
            self.control_room_connections.remove(websocket)

    def disconnect_vehicle(self, vehicle_id: str):
        if vehicle_id in self.vehicle_connections:
            del self.vehicle_connections[vehicle_id]

    async def broadcast_to_control_room(self, message: dict):
        dead_connections = []
        for connection in self.control_room_connections:
            try:
                await connection.send_json(message)
            except:
                dead_connections.append(connection)
        for conn in dead_connections:
            self.control_room_connections.remove(conn)

    async def send_to_vehicle(self, vehicle_id: str, message: dict):
        if vehicle_id in self.vehicle_connections:
            try:
                await self.vehicle_connections[vehicle_id].send_json(message)
            except:
                del self.vehicle_connections[vehicle_id]

manager = ConnectionManager()

# ═══════════════════════════════════════════════════════════════
# Weather Service - OpenMeteo API
# ═══════════════════════════════════════════════════════════════

def degrees_to_direction(degrees: float) -> str:
    """تحويل درجات إلى اتجاه"""
    directions = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"]
    index = round(degrees / 22.5) % 16
    return directions[index]

def degrees_to_direction_arabic(degrees: float) -> str:
    """تحويل درجات إلى اتجاه بالعربي"""
    directions = ["شمال","شمال شمال شرق","شمال شرق","شرق شمال شرق",
                 "شرق","شرق جنوب شرق","جنوب شرق","جنوب جنوب شرق",
                 "جنوب","جنوب جنوب غرب","جنوب غرب","غرب جنوب غرب",
                 "غرب","غرب شمال غرب","شمال غرب","شمال شمال غرب"]
    index = round(degrees / 22.5) % 16
    return directions[index]

def get_wind_danger(speed: float) -> str:
    if speed < 10: return "low"
    elif speed < 25: return "medium"
    elif speed < 40: return "high"
    else: return "critical"

def get_wind_description(speed: float) -> str:
    if speed < 10: return "رياح خفيفة"
    elif speed < 25: return "رياح معتدلة"
    elif speed < 40: return "رياح قوية"
    else: return "رياح عاصفة - خطر شديد"

def calculate_fire_risk(temp: float, humidity: float, wind_speed: float) -> dict:
    temp_factor = max(0, (temp - 15) / 20)
    humidity_factor = max(0, (100 - humidity) / 100)
    wind_factor = min(1, wind_speed / 50)
    
    fire_risk_index = (temp_factor * 30 + humidity_factor * 40 + wind_factor * 30) * 100
    
    if fire_risk_index < 30:
        level, description, color = "low", "خطر حريق منخفض", "#48bb78"
    elif fire_risk_index < 50:
        level, description, color = "medium", "خطر حريق معتدل", "#ecc94b"
    elif fire_risk_index < 70:
        level, description, color = "high", "خطر حريق مرتفع", "#ed8936"
    else:
        level, description, color = "critical", "خطر حريق حرج", "#f56565"
    
    recommendations = []
    if level == "critical":
        recommendations = [
            "⚠️ تنبيه: ظروف خطيرة للغاية",
            "منع جميع الأنشطة المحتمل خطورتها",
            "أقصى درجات الجاهزية"
        ]
    elif level == "high":
        recommendations = [
            "توخي الحذر الشديد",
            "تجنب الأنشطة التي قد تسبب حرائق",
            "زيادة الجاهزية"
        ]
    
    return {
        "index": round(fire_risk_index, 1),
        "level": level,
        "description": description,
        "color": color,
        "recommendations": recommendations,
        "factors": {
            "temperature": round(temp_factor * 100, 1),
            "humidity": round(humidity_factor * 100, 1),
            "wind": round(wind_factor * 100, 1)
        }
    }

async def get_weather_for_location(lat: float, lng: float) -> dict:
    """جلب بيانات الطقس من OpenMeteo"""
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lng,
        "current": [
            "temperature_2m",
            "relative_humidity_2m",
            "apparent_temperature",
            "precipitation",
            "weather_code",
            "wind_speed_10m",
            "wind_direction_10m",
            "wind_gusts_10m"
        ],
        "timezone": "Asia/Kuwait"
    }
    
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            data = response.json()
            
            current = data.get("current", {})
            wind_speed = current.get("wind_speed_10m", 0)
            wind_direction = current.get("wind_direction_10m", 0)
            temp = current.get("temperature_2m", 0)
            humidity = current.get("relative_humidity_2m", 0)
            
            fire_risk = calculate_fire_risk(temp, humidity, wind_speed)
            
            return {
                "location": {"latitude": lat, "longitude": lng},
                "timestamp": current.get("time"),
                "temperature": {
                    "value": temp,
                    "unit": "°C",
                    "feels_like": current.get("apparent_temperature")
                },
                "humidity": {"value": humidity, "unit": "%"},
                "precipitation": {"value": current.get("precipitation", 0), "unit": "mm"},
                "wind": {
                    "speed": {"value": wind_speed, "unit": "km/h"},
                    "direction": {
                        "degrees": wind_direction,
                        "text": degrees_to_direction(wind_direction),
                        "text_ar": degrees_to_direction_arabic(wind_direction)
                    },
                    "gusts": {"value": current.get("wind_gusts_10m", 0), "unit": "km/h"},
                    "danger_level": get_wind_danger(wind_speed),
                    "description": get_wind_description(wind_speed)
                },
                "fire_risk": fire_risk,
                "weather_code": current.get("weather_code", 0)
            }
    except Exception as e:
        print(f"Weather API error: {e}")
        return None

# ═══════════════════════════════════════════════════════════════
# Pathfinding & Route Calculation
# ═══════════════════════════════════════════════════════════════

def calculate_distance(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """حساب المسافة بين نقطتين (Haversine formula)"""
    R = 6371
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlng / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def generate_route_path(start: Location, end: Location) -> List[Dict[str, float]]:
    """توليد مسار بسيط"""
    steps = 25
    path = []
    for i in range(steps + 1):
        t = i / steps
        path.append({
            'x': start.lat + (end.lat - start.lat) * t,
            'y': start.lng + (end.lng - start.lng) * t
        })
    return path

def generate_instructions(start: Location, end: Location, distance: float) -> List[str]:
    """توليد تعليمات الملاحة"""
    instructions = [
        f"ابدأ من {start.address}",
        f"اتجه نحو {end.address}",
        f"استمر لمسافة {distance:.2f} كم",
        f"الوصول إلى الوجهة: {end.address}"
    ]
    return instructions

# ═══════════════════════════════════════════════════════════════
# REST API Endpoints
# ═══════════════════════════════════════════════════════════════

@app.get("/")
async def root():
    return {
        "message": "STJaba Emergency Response System API",
        "version": "1.0.0",
        "location": "Al Wafra, Kuwait (27.06505, 49.57224)",
        "status": "operational"
    }

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "timestamp": datetime.now().isoformat(),
        "control_room_connections": len(manager.control_room_connections),
        "vehicle_connections": len(manager.vehicle_connections),
        "total_incidents": len(incidents_db),
        "total_vehicles": len(vehicles_db)
    }

# ─────────────────────────────────────────────────────────────
# Incidents Endpoints
# ─────────────────────────────────────────────────────────────

@app.post("/api/incidents", status_code=201)
async def create_incident(incident: Incident):
    """Control Room: إنشاء حادثة جديدة"""
    incident.id = str(uuid.uuid4())
    incident.created_at = datetime.now()
    incident.updated_at = datetime.now()
    
    incident_dict = incident.dict()
    incidents_db[incident.id] = incident_dict
    
    # جلب الطقس للموقع
    weather = await get_weather_for_location(
        incident.location.lat,
        incident.location.lng
    )
    if weather:
        incident_dict['weather'] = weather
        weather_cache[incident.id] = weather
    
    # إشعار Control Rooms
    await manager.broadcast_to_control_room({
        "type": "new_incident",
        "data": incident_dict
    })
    
    return incident_dict

@app.get("/api/incidents")
async def get_incidents(status: Optional[str] = None):
    """Control Room: جلب جميع الحوادث"""
    incidents = list(incidents_db.values())
    
    if status:
        incidents = [i for i in incidents if i['status'] == status]
    
    incidents.sort(key=lambda x: x['created_at'], reverse=True)
    
    # إضافة الطقس
    for inc in incidents:
        if inc['id'] in weather_cache:
            inc['weather'] = weather_cache[inc['id']]
    
    return incidents

@app.get("/api/incidents/{incident_id}")
async def get_incident(incident_id: str):
    if incident_id not in incidents_db:
        raise HTTPException(status_code=404, detail="Incident not found")
    
    incident = incidents_db[incident_id]
    if incident_id in weather_cache:
        incident['weather'] = weather_cache[incident_id]
    
    return incident

@app.post("/api/incidents/{incident_id}/assign")
async def assign_vehicle_to_incident(incident_id: str, data: dict):
    """Control Room: تعيين مركبة لحادثة"""
    if incident_id not in incidents_db:
        raise HTTPException(status_code=404, detail="Incident not found")
    
    vehicle_id = data.get('vehicle_id')
    if vehicle_id not in vehicles_db:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    incidents_db[incident_id]['status'] = 'assigned'
    incidents_db[incident_id]['assigned_vehicle_id'] = vehicle_id
    incidents_db[incident_id]['updated_at'] = datetime.now().isoformat()
    
    vehicles_db[vehicle_id]['status'] = 'busy'
    vehicles_db[vehicle_id]['current_incident_id'] = incident_id
    
    incident_data = incidents_db[incident_id].copy()
    if incident_id in weather_cache:
        incident_data['weather'] = weather_cache[incident_id]
    
    # إرسال للمركبة
    await manager.send_to_vehicle(vehicle_id, {
        "type": "assignment",
        "incident": incident_data
    })
    
    # إشعار Control Room
    await manager.broadcast_to_control_room({
        "type": "incident_assigned",
        "incident_id": incident_id,
        "vehicle_id": vehicle_id
    })
    
    return incidents_db[incident_id]

@app.post("/api/incidents/{incident_id}/complete")
async def complete_incident(incident_id: str, data: dict):
    """Vehicle: تحديد الحادثة كمكتملة"""
    if incident_id not in incidents_db:
        raise HTTPException(status_code=404, detail="Incident not found")
    
    vehicle_id = data.get('vehicle_id')
    
    incidents_db[incident_id]['status'] = 'resolved'
    incidents_db[incident_id]['updated_at'] = datetime.now().isoformat()
    
    if vehicle_id and vehicle_id in vehicles_db:
        vehicles_db[vehicle_id]['status'] = 'available'
        vehicles_db[vehicle_id]['current_incident_id'] = None
    
    await manager.broadcast_to_control_room({
        "type": "incident_completed",
        "incident_id": incident_id,
        "vehicle_id": vehicle_id
    })
    
    return {"status": "success"}

# ─────────────────────────────────────────────────────────────
# Vehicles Endpoints
# ─────────────────────────────────────────────────────────────

@app.post("/api/vehicles", status_code=201)
async def add_vehicle(vehicle: Vehicle):
    """Control Room: إضافة مركبة جديدة"""
    vehicle.id = str(uuid.uuid4())
    vehicle.created_at = datetime.now()
    
    vehicles_db[vehicle.id] = vehicle.dict()
    
    await manager.broadcast_to_control_room({
        "type": "new_vehicle",
        "data": vehicles_db[vehicle.id]
    })
    
    return vehicles_db[vehicle.id]

@app.get("/api/vehicles")
async def get_vehicles(status: Optional[str] = None):
    vehicles = list(vehicles_db.values())
    if status:
        vehicles = [v for v in vehicles if v['status'] == status]
    return vehicles

@app.get("/api/vehicles/{vehicle_id}")
async def get_vehicle(vehicle_id: str):
    if vehicle_id not in vehicles_db:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    return vehicles_db[vehicle_id]

@app.patch("/api/vehicles/{vehicle_id}/status")
async def update_vehicle_status(vehicle_id: str, data: dict):
    if vehicle_id not in vehicles_db:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    status = data.get('status')
    vehicles_db[vehicle_id]['status'] = status
    
    await manager.send_to_vehicle(vehicle_id, {
        "type": "status_changed",
        "status": status
    })
    
    return vehicles_db[vehicle_id]

@app.patch("/api/vehicles/{vehicle_id}/location")
async def update_vehicle_location(vehicle_id: str, location: Location):
    if vehicle_id not in vehicles_db:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    vehicles_db[vehicle_id]['location'] = location.dict()
    
    await manager.broadcast_to_control_room({
        "type": "vehicle_location_update",
        "vehicle_id": vehicle_id,
        "location": location.dict()
    })
    
    return {"status": "success"}

# ─────────────────────────────────────────────────────────────
# Route Calculation
# ─────────────────────────────────────────────────────────────

@app.post("/api/route/calculate")
async def calculate_route(data: dict):
    """Vehicle: حساب المسار"""
    vehicle_id = data.get('vehicle_id')
    destination = data.get('destination')
    
    if vehicle_id not in vehicles_db:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    
    vehicle = vehicles_db[vehicle_id]
    if not vehicle.get('location'):
        raise HTTPException(status_code=400, detail="Vehicle location not set")
    
    start_location = Location(**vehicle['location'])
    end_location = Location(**destination)
    
    distance = calculate_distance(
        start_location.lat, start_location.lng,
        end_location.lat, end_location.lng
    )
    
    estimated_time = int((distance / 60) * 60)
    path = generate_route_path(start_location, end_location)
    instructions = generate_instructions(start_location, end_location, distance)
    
    route = {
        "distance": distance,
        "estimated_time": estimated_time,
        "path": path,
        "instructions": instructions
    }
    
    await manager.send_to_vehicle(vehicle_id, {
        "type": "route_update",
        "route": route
    })
    
    return route

# ─────────────────────────────────────────────────────────────
# Weather Endpoints
# ─────────────────────────────────────────────────────────────

@app.get("/api/weather/current")
async def get_current_weather(lat: float, lng: float):
    """جلب الطقس الحالي"""
    weather = await get_weather_for_location(lat, lng)
    if not weather:
        raise HTTPException(status_code=500, detail="Failed to fetch weather")
    return weather

@app.get("/api/weather/incident/{incident_id}")
async def get_weather_for_incident(incident_id: str):
    """جلب الطقس لحادثة معينة"""
    if incident_id not in incidents_db:
        raise HTTPException(status_code=404, detail="Incident not found")
    
    incident = incidents_db[incident_id]
    location = incident.get('location')
    
    if not location:
        raise HTTPException(status_code=400, detail="Location not available")
    
    weather = await get_weather_for_location(location['lat'], location['lng'])
    if not weather:
        raise HTTPException(status_code=500, detail="Failed to fetch weather")
    
    weather_cache[incident_id] = weather
    
    return {
        "incident_id": incident_id,
        "incident_title": incident.get('title'),
        "location": location,
        "weather": weather
    }

# ─────────────────────────────────────────────────────────────
# Dashboard & Statistics
# ─────────────────────────────────────────────────────────────

@app.get("/api/dashboard/stats")
async def get_dashboard_stats():
    total_incidents = len(incidents_db)
    pending = sum(1 for i in incidents_db.values() if i['status'] == 'pending')
    in_progress = sum(1 for i in incidents_db.values() if i['status'] in ['assigned', 'in_progress'])
    resolved = sum(1 for i in incidents_db.values() if i['status'] == 'resolved')
    active_vehicles = sum(1 for v in vehicles_db.values() if v['status'] in ['available', 'busy'])
    
    # جلب طقس الموقع الافتراضي
    default_weather = await get_weather_for_location(
        DEFAULT_LOCATION['lat'],
        DEFAULT_LOCATION['lng']
    )
    
    return {
        "total_incidents": total_incidents,
        "pending_incidents": pending,
        "in_progress": in_progress,
        "resolved": resolved,
        "active_vehicles": active_vehicles,
        "total_vehicles": len(vehicles_db),
        "default_location": DEFAULT_LOCATION,
        "current_weather": default_weather
    }

# ═══════════════════════════════════════════════════════════════
# WebSocket Endpoints
# ═══════════════════════════════════════════════════════════════

@app.websocket("/ws/control_room/{client_id}")
async def websocket_control_room(websocket: WebSocket, client_id: str):
    await manager.connect_control_room(websocket)
    
    try:
        await websocket.send_json({
            "type": "connected",
            "message": "Connected to Control Room",
            "client_id": client_id
        })
        
        while True:
            data = await websocket.receive_json()
            if data['type'] == 'ping':
                await websocket.send_json({"type": "pong", "timestamp": datetime.now().isoformat()})
    except WebSocketDisconnect:
        manager.disconnect_control_room(websocket)

@app.websocket("/ws/vehicle/{vehicle_id}")
async def websocket_vehicle(websocket: WebSocket, vehicle_id: str):
    await manager.connect_vehicle(websocket, vehicle_id)
    
    try:
        await websocket.send_json({
            "type": "connected",
            "message": "Connected to vehicle channel",
            "vehicle_id": vehicle_id
        })
        
        # إرسال المهمة الحالية
        if vehicle_id in vehicles_db:
            vehicle = vehicles_db[vehicle_id]
            if vehicle.get('current_incident_id'):
                incident_id = vehicle['current_incident_id']
                if incident_id in incidents_db:
                    incident_data = incidents_db[incident_id].copy()
                    if incident_id in weather_cache:
                        incident_data['weather'] = weather_cache[incident_id]
                    await websocket.send_json({
                        "type": "current_assignment",
                        "incident": incident_data
                    })
        
        while True:
            data = await websocket.receive_json()
            
            if data['type'] == 'location_update':
                if vehicle_id in vehicles_db:
                    vehicles_db[vehicle_id]['location'] = data['location']
                    await manager.broadcast_to_control_room({
                        "type": "vehicle_location_update",
                        "vehicle_id": vehicle_id,
                        "location": data['location']
                    })
            elif data['type'] == 'ping':
                await websocket.send_json({"type": "pong", "timestamp": datetime.now().isoformat()})
    
    except WebSocketDisconnect:
        manager.disconnect_vehicle(vehicle_id)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)