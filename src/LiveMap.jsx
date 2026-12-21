import { Fragment, useEffect, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  Polyline,
  Tooltip,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { api } from "./api";
import { priorityFor } from "./priority";
import "leaflet/dist/leaflet.css";
function getDistanceBetweenPoints(point1, point2) {
  const earthRadius = 6371000;

  const lat1 = (point1[0] * Math.PI) / 180;
  const lat2 = (point2[0] * Math.PI) / 180;

  const deltaLat =
    ((point2[0] - point1[0]) * Math.PI) / 180;

  const deltaLng =
    ((point2[1] - point1[1]) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(deltaLng / 2) ** 2;

  const c =
    2 *
    Math.atan2(
      Math.sqrt(a),
      Math.sqrt(1 - a)
    );

  return earthRadius * c;
}
const userIcon = L.divIcon({
  className: "user-location-icon",
  html: `<div class="user-dot">📍</div>`,
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});

const questIcon = (emoji) => L.divIcon({
  className: "quest-location-icon",
  html: `<div class="quest-pin">${emoji}</div>`,
  iconSize: [48, 48],
  iconAnchor: [24, 24],
});
const clusterIcon = (count) => L.divIcon({ className: "quest-cluster-icon", html: `<div class="quest-cluster-pin"><span>✦ ${count}</span><small>QUESTS · TAP TO OPEN</small></div>`, iconSize: [108, 54], iconAnchor: [54, 27] });

function RecenterMap({ position }) {
  const map = useMap();

  useEffect(() => {
    if (position) {
      map.flyTo(position, 16, {
        duration: 1.5,
      });
    }
  }, [position, map]);

  return null;
}

function LiveLocation({ onLocation }) {
  const map = useMap();

  useEffect(() => {
    map.locate({
      watch: true,
      enableHighAccuracy: true,
    });

    const handleLocation = (event) => {
      onLocation([
        event.latlng.lat,
        event.latlng.lng,
      ]);
    };

    map.on("locationfound", handleLocation);

    return () => {
      map.off("locationfound", handleLocation);
      map.stopLocate();
    };
  }, [map, onLocation]);

  return null;
}

function LiveMap({
  onQuestClick,
  onRouteInfo,
  onDistanceUpdate,
}) {
  const [position, setPosition] = useState(null);
  const [route, setRoute] = useState(null);
  const [quests, setQuests] = useState([]);
  const [expandedCluster, setExpandedCluster] = useState(null);
    const [routeInfo, setRouteInfo] = useState(null);

  // Fallback location: Pune
  const defaultLocation = [18.5204, 73.8567];

  const center = position || defaultLocation;
  const clusters = [];
  quests.forEach((quest) => {
    let group = clusters.find((candidate) => getDistanceBetweenPoints(candidate.center, quest.position) < 30);
    if (!group) { group = { id: String(quest.id), center: quest.position, quests: [] }; clusters.push(group); }
    group.quests.push(quest);
  });

useEffect(() => {
  let mounted = true;
  api.getQuests()
    .then(({ quests: data }) => {
      if (mounted) setQuests(data.map((quest) => ({
        ...quest,
        position: [quest.latitude, quest.longitude],
        icon: "🌱",
        xp: quest.solver_xp,
      })));
    })
    .catch((error) => console.error("Could not load quests:", error));
  return () => { mounted = false; };
}, []);

useEffect(() => {
  if (!position || quests.length === 0) {
    return;
  }

  const distance = getDistanceBetweenPoints(
    position,
    quests[0].position
  );

  if (onDistanceUpdate) {
  onDistanceUpdate(distance);
}

}, [position, quests, onDistanceUpdate]);
useEffect(() => {
  if (!position || quests.length === 0) {
    return;
  }

  const destination = quests[0].position;

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${position[1]},${position[0]};` +
    `${destination[1]},${destination[0]}` +
    `?overview=full&geometries=geojson&steps=true`;

  fetch(url)
    .then((response) => response.json())
    .then((data) => {

      alert("OSRM RESPONSE RECEIVED");

      if (data.code !== "Ok") {
        console.log("OSRM ERROR:", data);
        return;
      }

      const routeData = data.routes[0];

      const coordinates =
        routeData.geometry.coordinates.map(
          ([lng, lat]) => [lat, lng]
        );

      setRoute(coordinates);

      alert(
        "ROUTE RECEIVED: " +
        coordinates.length +
        " points"
      );

      setRouteInfo({
        distance: routeData.distance,
        duration: routeData.duration,
        steps: routeData.legs[0]?.steps || [],
      });
      if (onRouteInfo) {
  onRouteInfo({
    distance: routeData.distance,
    duration: routeData.duration,
    steps: routeData.legs[0]?.steps || [],
  });
}

    })
    .catch((error) => {
      console.error("Routing error:", error);
    });

}, [position, quests, onRouteInfo]);
  return (
    <div className="real-map-wrapper">

      <MapContainer
        center={center}
        zoom={16}
        className="real-map"
      >

        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <LiveLocation
          onLocation={setPosition}
        />

        <RecenterMap
          position={position}
        />
        {route && (
  <Polyline
    positions={route}
    pathOptions={{
      color: "#20bd62",
      weight: 7,
      opacity: 0.9,
    }}
  />
)}

        {position && (
          <>
            <Marker
              position={position}
              icon={userIcon}
            >
              <Popup>
                <strong>You are here 📍</strong>
                <br />
                Your live location.
              </Popup>
            </Marker>

            <Circle
              center={position}
              radius={80}
              pathOptions={{
                color: "#20c968",
                fillColor: "#20c968",
                fillOpacity: 0.12,
              }}
            />
          </>
        )}

        {clusters.flatMap((cluster) => {
          if (cluster.quests.length > 1 && expandedCluster !== cluster.id) {
            return [<Marker key={`cluster-${cluster.id}`} position={cluster.center} icon={clusterIcon(cluster.quests.length)} eventHandlers={{ click: () => setExpandedCluster(cluster.id) }} />];
          }
          const spread = cluster.quests.length > 1;
          return cluster.quests.map((quest, index) => {
            const offset = (index - (cluster.quests.length - 1) / 2) * 82;
            const arc = Math.abs(index - (cluster.quests.length - 1) / 2) * 5;
            const position = spread
              ? [cluster.center[0] + 0.00027 + arc / 111320, cluster.center[1] + offset / (111320 * Math.cos(cluster.center[0] * Math.PI / 180))]
              : quest.position;
            const priority = priorityFor(quest);
            const emoji = { tree_plantation: "🌱", garbage_collection: "🗑️", road_damage: "🕳️" }[quest.category] || "📍";
            return <Fragment key={quest.id}>
              {spread && <Polyline positions={[cluster.center, position]} pathOptions={{ color: "#36b96d", weight: 3, opacity: 0.72, dashArray: "5 7" }} />}
              <Marker position={position} icon={questIcon(emoji)}>
                {spread && <Tooltip permanent direction="top" offset={[0, -18]} className="quest-marker-label">{quest.title}</Tooltip>}
                <Popup>
                  <div className="quest-popup">
                    <div className="popup-icon">{emoji}</div>
                    <h3>{quest.title}</h3>
                    <p>{quest.description}</p>
                    <span className={`quest-priority ${priority.className}`}>{priority.label} · {quest.impact_score}/100</span>
                    <strong className="popup-xp">+{quest.xp} XP</strong>
                    <button onClick={() => onQuestClick(quest)}>View Quest →</button>
                  </div>
                </Popup>
              </Marker>
            </Fragment>;
          });
        })}

      </MapContainer>

      {!position && (
        <div className="location-loading">
          📍 Finding your location...
        </div>
      )}

      {position && (
        <div className="location-status">
          🟢 Live location active
        </div>
      )}
      {expandedCluster && <button className="collapse-quest-cluster" onClick={() => setExpandedCluster(null)}>× Close quest spread</button>}
      {routeInfo && (
  <div className="route-info-card">

    <strong>
      📍 Clean Your Street
    </strong>

    <span>
      📏 {Math.round(routeInfo.distance)} m away
    </span>

  </div>
)}

    </div>
  );
}

export default LiveMap;
