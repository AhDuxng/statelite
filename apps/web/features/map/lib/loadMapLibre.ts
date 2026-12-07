// MapLibre v6 resolves its worker next to the bundled chunk, where the bundler never copies it;
// scripts/copyMaplibreWorker.mjs puts it in public/vendor and this points the library there.
export async function loadMapLibre() {
  const [module, { Protocol }] = await Promise.all([
    import('maplibre-gl'),
    import('pmtiles'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  module.setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${module.getVersion()}`);
  module.addProtocol('pmtiles', new Protocol().tile);
  return module;
}
