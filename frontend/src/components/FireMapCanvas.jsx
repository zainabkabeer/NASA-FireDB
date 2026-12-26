import { useEffect, useMemo } from "react";

import { HeatLayer } from "leaflet.heat";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  Pane,
  TileLayer,
  ZoomControl,
  useMap
} from "react-leaflet";

function MapResize() {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 200);
    const handleResize = () => map.invalidateSize();

    window.addEventListener("resize", handleResize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", handleResize);
    };
  }, [map]);

  return null;
}

function SatelliteBasemap() {
  return (
    <>
      <TileLayer
        attribution='Imagery &copy; <a href="https://www.esri.com/">Esri</a>'
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        maxZoom={18}
      />

      <Pane
        name="countryLabels"
        style={{ zIndex: 650, pointerEvents: "none" }}
      >
        <TileLayer
          pane="countryLabels"
          attribution='Labels &copy; <a href="https://www.esri.com/">Esri</a>'
          url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
          maxZoom={18}
        />
      </Pane>
    </>
  );
}

function FireHeatmap({ points }) {
  const map = useMap();

  useEffect(() => {
    if (!points.length) {
      return undefined;
    }

    // leaflet.heat 1.x exports a HeatLayer class. The old L.heatLayer()
    // factory is no longer registered by the ESM build.
    const heatLayer = new HeatLayer(points, {
      radius: 28,
      blur: 22,
      maxZoom: 12,
      minOpacity: 0.4,
      max: 1.0,
      gradient: {
        0.2: "#00FFFF",
        0.4: "#0080FF",
        0.6: "#0000FF",
        0.8: "#7C3AED",
        0.9: "#FFFF00",
        0.95: "#FF9900",
        1.0: "#FF0000"
      }
    });

    heatLayer.addTo(map);

    return () => {
      map.removeLayer(heatLayer);
    };
  }, [map, points]);

  return null;
}

export default function FireMapCanvas({ fires = [] }) {
  const points = useMemo(
    () =>
      fires
        .map((fire) => {
          const latitude = Number(fire.latitude);
          const longitude = Number(fire.longitude);

          if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
          ) {
            return null;
          }

          return [latitude, longitude, 0.8];
        })
        .filter(Boolean),
    [fires]
  );

  return (
    <MapContainer
      className="fire-map-canvas"
      center={[20, 0]}
      zoom={3}
      minZoom={2}
      maxZoom={12}
      scrollWheelZoom
      zoomControl={false}
    >
      <ZoomControl position="topright" />
      <MapResize />
      <SatelliteBasemap />
      <FireHeatmap points={points} />
    </MapContainer>
  );
}
