import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { type Project } from "@shared/schema";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";

// Fix for missing default Leaflet icons in Webpack/Vite
// Use Unsplash URLs for custom marker icons if you want to be fancy, but standard fix is safest
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

interface MapComponentProps {
  projects: Project[];
  className?: string;
  center?: [number, number];
  zoom?: number;
}

export default function MapComponent({ 
  projects, 
  className = "h-[400px] w-full rounded-2xl overflow-hidden shadow-lg",
  center = [-6.2088, 106.8456], // Jakarta
  zoom = 10
}: MapComponentProps) {
  return (
    <div className={className}>
      <MapContainer 
        center={center} 
        zoom={zoom} 
        scrollWheelZoom={false} 
        className="h-full w-full z-0"
        attributionControl={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {projects.map((project) => (
          <Marker 
            key={project.id} 
            position={[project.latitude, project.longitude]}
          >
            <Popup className="font-sans">
              <div className="p-1 min-w-[200px]">
                <h3 className="font-bold text-lg mb-1 text-primary">{project.name}</h3>
                <div className="flex items-center justify-between mb-3">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    project.status === 'Completed' ? 'bg-green-100 text-green-700' :
                    project.status === 'Delayed' ? 'bg-red-100 text-red-700' :
                    'bg-blue-100 text-blue-700'
                  }`}>
                    {project.status}
                  </span>
                  <span className="text-xs text-gray-500">
                    ID: #{project.id}
                  </span>
                </div>
                <Link href={`/projects/${project.id}`} className="block w-full">
                  <button className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-white text-sm py-2 rounded-lg transition-colors">
                    View Details
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
