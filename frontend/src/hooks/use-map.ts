import { useEffect, useState, MutableRefObject } from 'react';
import { Map, TileLayer } from 'leaflet';

const MAP_SETTINGS = {
  TILE_LAYER: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
};

const useMap = (
  mapRef: MutableRefObject<HTMLElement | null>
): Map | null => {
  const [map, setMap] = useState<Map | null>(null);

  useEffect(() => {
    if (mapRef.current !== null) {
      const instance = new Map(mapRef.current);

      const layer = new TileLayer(
        MAP_SETTINGS.TILE_LAYER,
        {
          attribution: MAP_SETTINGS.ATTRIBUTION,
        }
      );

      instance.addLayer(layer);

      setMap(instance);
      return () => { instance.remove(); };
    }
  }, [mapRef]);

  return map;
};

export default useMap;
