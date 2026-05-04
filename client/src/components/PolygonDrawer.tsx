import { useEffect, useRef, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { Button } from "@/components/ui/button";
import { Upload, Trash2, MapIcon } from "lucide-react";

interface PolygonDrawerProps {
    onGeometryChange: (geometry: string | null) => void;
    initialGeometry?: string | null;
}

// Inner component that has access to map
function GeomanControls({ onGeometryChange, initialGeometry }: PolygonDrawerProps) {
    const map = useMap();
    const drawnLayerRef = useRef<L.FeatureGroup | null>(null);
    const [hasPolygon, setHasPolygon] = useState(false);

    useEffect(() => {
        if (!map) return;

        // Initialize layer group for drawn items
        const drawnLayer = new L.FeatureGroup();
        drawnLayerRef.current = drawnLayer;
        map.addLayer(drawnLayer);

        // Add Geoman controls
        map.pm.addControls({
            position: "topleft",
            drawCircle: false,
            drawMarker: false,
            drawPolyline: false,
            drawCircleMarker: false,
            drawText: false,
            drawRectangle: true,
            drawPolygon: true,
            editMode: true,
            dragMode: true,
            cutPolygon: false,
            removalMode: true,
            rotateMode: false,
        });

        // Load initial geometry if exists
        if (initialGeometry) {
            try {
                const geoJson = JSON.parse(initialGeometry);
                const layer = L.geoJSON(geoJson);
                layer.eachLayer((l) => {
                    drawnLayer.addLayer(l);
                });
                setHasPolygon(true);
                // Fit map to polygon bounds
                if (drawnLayer.getLayers().length > 0) {
                    map.fitBounds(drawnLayer.getBounds(), { padding: [50, 50] });
                }
            } catch (e) {
                console.error("Failed to parse initial geometry", e);
            }
        }

        // Listen for create events
        map.on("pm:create", (e: any) => {
            drawnLayer.addLayer(e.layer);
            updateGeometry();
        });

        // Listen for edit/remove events
        map.on("pm:edit", updateGeometry);
        map.on("pm:remove", (e: any) => {
            drawnLayer.removeLayer(e.layer);
            updateGeometry();
        });

        function updateGeometry() {
            const layers = drawnLayer.getLayers();
            if (layers.length === 0) {
                setHasPolygon(false);
                onGeometryChange(null);
                return;
            }

            // Convert all layers to GeoJSON FeatureCollection
            const features: any[] = [];
            layers.forEach((layer: any) => {
                if (layer.toGeoJSON) {
                    features.push(layer.toGeoJSON());
                }
            });

            const featureCollection = {
                type: "FeatureCollection",
                features: features,
            };

            setHasPolygon(true);
            onGeometryChange(JSON.stringify(featureCollection));
        }

        return () => {
            map.pm.removeControls();
            map.removeLayer(drawnLayer);
            map.off("pm:create");
            map.off("pm:edit");
            map.off("pm:remove");
        };
    }, [map, initialGeometry, onGeometryChange]);

    const handleClearAll = () => {
        if (drawnLayerRef.current) {
            drawnLayerRef.current.clearLayers();
            setHasPolygon(false);
            onGeometryChange(null);
        }
    };

    return hasPolygon ? (
        <Button
            type="button"
            variant="destructive"
            size="sm"
            className="absolute top-2 right-2 z-[1000] gap-1"
            onClick={handleClearAll}
        >
            <Trash2 className="w-3 h-3" /> Hapus Area
        </Button>
    ) : null;
}

// Main component
export default function PolygonDrawer({ onGeometryChange, initialGeometry }: PolygonDrawerProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const content = event.target?.result as string;
                let geoJson;

                if (file.name.endsWith(".geojson") || file.name.endsWith(".json")) {
                    geoJson = JSON.parse(content);
                } else if (file.name.endsWith(".kml")) {
                    // Basic KML to GeoJSON conversion
                    const parser = new DOMParser();
                    const kml = parser.parseFromString(content, "text/xml");
                    geoJson = kmlToGeoJson(kml);
                } else {
                    throw new Error("Unsupported file format");
                }

                onGeometryChange(JSON.stringify(geoJson));
            } catch (error) {
                console.error("Failed to parse file:", error);
                alert("Gagal membaca file. Pastikan format file benar (GeoJSON atau KML).");
            }
        };
        reader.readAsText(file);

        // Reset input
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <MapIcon className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Area Proyek (Opsional)</span>
                </div>
                <div className="flex gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".geojson,.json,.kml"
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="gap-1 text-xs"
                    >
                        <Upload className="w-3 h-3" /> Import GeoJSON/KML
                    </Button>
                </div>
            </div>
            <p className="text-xs text-muted-foreground">
                Gunakan tools di pojok kiri peta untuk menggambar area proyek, atau import file GeoJSON/KML.
            </p>
        </div>
    );
}

// Export the map controls component for use inside MapContainer
export { GeomanControls };

// Simple KML to GeoJSON converter
function kmlToGeoJson(kml: Document): any {
    const features: any[] = [];
    const placemarks = kml.getElementsByTagName("Placemark");

    for (let i = 0; i < placemarks.length; i++) {
        const placemark = placemarks[i];
        const polygons = placemark.getElementsByTagName("Polygon");

        for (let j = 0; j < polygons.length; j++) {
            const coordinates = polygons[j].getElementsByTagName("coordinates")[0]?.textContent;
            if (coordinates) {
                const coords = coordinates
                    .trim()
                    .split(/\s+/)
                    .map((coord) => {
                        const [lng, lat] = coord.split(",").map(Number);
                        return [lng, lat];
                    })
                    .filter((c) => !isNaN(c[0]) && !isNaN(c[1]));

                if (coords.length > 2) {
                    features.push({
                        type: "Feature",
                        properties: {},
                        geometry: {
                            type: "Polygon",
                            coordinates: [coords],
                        },
                    });
                }
            }
        }
    }

    return {
        type: "FeatureCollection",
        features,
    };
}
