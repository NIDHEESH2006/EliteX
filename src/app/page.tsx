"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Shield, Search, RefreshCw, Volume2, VolumeX, Video, VideoOff,
  Thermometer, Wind, Droplets, Gauge, Eye, Sunrise, Sunset,
  Activity, MapPin, X, Flame, CloudRain,
} from "lucide-react";

const Globe = dynamic(() => import("react-globe.gl"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center text-emerald-500 font-mono animate-pulse uppercase tracking-[0.5em] text-xs">
      Establishing Orbital Link...
    </div>
  ),
});

type Zone = { lat: number; lng: number; city: string; type: string };

type WeatherInfo = {
  city: string;
  lat: number;
  lng: number;
  temp: number;
  feels: number;
  wind: number;
  humidity: number;
  pressure: number;
  vis: number;
  desc: string;
  sunrise: number;
  sunset: number;
  aqi?: number;
};

const INITIAL_ZONES: Zone[] = [
  { lat: 25.27, lng: 55.29, city: "Dubai", type: "HEAT_ANOMALY" },
  { lat: 40.71, lng: -74.0, city: "New York", type: "FLOOD_RISK" },
  { lat: 19.07, lng: 72.87, city: "Mumbai", type: "STORM_SYNC" },
  { lat: 35.67, lng: 139.65, city: "Tokyo", type: "SEISMIC_GRID" },
  { lat: 28.61, lng: 77.2, city: "Delhi", type: "AIR_QUALITY" },
];

const VIDEOS = ["QaWWdg5qrdg", "KNUKou0gFxE", "9yOfV6Eh464", "tN5v5eiL2zY", "M7lc1UVf-VE"];
const AUDIO_ID = "5gO0xpY_Y3E";
const AQI_LABELS = ["", "Good", "Fair", "Moderate", "Poor", "Very Poor"];
const AQI_COLORS = ["", "text-emerald-400", "text-lime-400", "text-yellow-400", "text-orange-400", "text-red-400"];
const REFRESH_MS = 5 * 60 * 1000;

const API_KEY =
  process.env.NEXT_PUBLIC_OPENWEATHER_KEY || "73a55a8803d65934551e3d5552156b1d";

async function fetchWeather(lat: number, lng: number, city?: string): Promise<WeatherInfo> {
  const [wRes, aRes] = await Promise.all([
    fetch(`https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${API_KEY}&units=metric`),
    fetch(`https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lng}&appid=${API_KEY}`),
  ]);
  if (!wRes.ok) throw new Error("weather failed");
  const w = await wRes.json();
  let aqi: number | undefined;
  try {
    if (aRes.ok) aqi = (await aRes.json()).list?.[0]?.main?.aqi;
  } catch {}
  return {
    city: city ?? w.name,
    lat,
    lng,
    temp: Math.round(w.main.temp),
    feels: Math.round(w.main.feels_like),
    wind: w.wind.speed,
    humidity: w.main.humidity,
    pressure: w.main.pressure,
    vis: w.visibility / 1000,
    desc: w.weather?.[0]?.description ?? "n/a",
    sunrise: w.sys.sunrise * 1000,
    sunset: w.sys.sunset * 1000,
    aqi,
  };
}

const fmtTime = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function Dashboard() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const globeRef = useRef<any>(null);
  const audioRef = useRef<HTMLIFrameElement>(null);
  const globeBox = useRef<HTMLDivElement>(null);

  const [zones, setZones] = useState<Zone[]>(INITIAL_ZONES);
  const [weather, setWeather] = useState<Record<string, WeatherInfo>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [showCams, setShowCams] = useState(false);
  const [size, setSize] = useState({ w: 800, h: 600 });

  // Keep the globe sized to its container
  useEffect(() => {
    const el = globeBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({ w: el.clientWidth, h: el.clientHeight })
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load weather for all zones
  const loadAll = useCallback(async (list: Zone[]) => {
    setLoading(true);
    const results = await Promise.allSettled(
      list.map((z) => fetchWeather(z.lat, z.lng, z.city))
    );
    setWeather((prev) => {
      const next = { ...prev };
      results.forEach((r, i) => {
        if (r.status === "fulfilled") next[list[i].city] = r.value;
      });
      return next;
    });
    setLastUpdate(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll(zones);
    const id = setInterval(() => loadAll(zones), REFRESH_MS);
    return () => clearInterval(id);
  }, [zones, loadAll]);

  const onGlobeReady = () => {
    const c = globeRef.current?.controls();
    if (c) {
      c.autoRotate = true;
      c.autoRotateSpeed = 0.5;
    }
    globeRef.current?.pointOfView({ altitude: 2.2 }, 0);
  };

  const focusZone = (z: Zone) => {
    setSelected(z.city);
    const c = globeRef.current?.controls();
    if (c) c.autoRotate = false;
    globeRef.current?.pointOfView({ lat: z.lat, lng: z.lng, altitude: 0.9 }, 1200);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearchError("");
    try {
      const res = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(q)}&appid=${API_KEY}&units=metric`
      );
      const data = await res.json();
      if (data.cod !== 200) throw new Error("not found");
      const zone: Zone = {
        lat: data.coord.lat,
        lng: data.coord.lon,
        city: data.name,
        type: "SEARCH_TARGET",
      };
      setZones((prev) => (prev.some((z) => z.city === zone.city) ? prev : [...prev, zone]));
      setQuery("");
      setTimeout(() => focusZone(zone), 400);
    } catch {
      setSearchError("Location not found");
      setTimeout(() => setSearchError(""), 2500);
    }
  };

  const resetGrid = () => {
    setZones(INITIAL_ZONES);
    setSelected(null);
    const c = globeRef.current?.controls();
    if (c) c.autoRotate = true;
    globeRef.current?.pointOfView({ altitude: 2.2 }, 1200);
  };

  const removeZone = (city: string) => {
    setZones((prev) => prev.filter((z) => z.city !== city));
    if (selected === city) setSelected(null);
  };

  const toggleAudio = () => {
    const win = audioRef.current?.contentWindow;
    if (!win) return;
    const cmd = (func: string) =>
      win.postMessage(JSON.stringify({ event: "command", func, args: "" }), "*");
    if (isMuted) {
      cmd("unMute");
      cmd("playVideo");
    } else {
      cmd("pauseVideo");
    }
    setIsMuted(!isMuted);
  };

  // Summary stats
  const stats = useMemo(() => {
    const list = zones.map((z) => weather[z.city]).filter(Boolean) as WeatherInfo[];
    if (!list.length) return null;
    const avg = Math.round(list.reduce((s, w) => s + w.temp, 0) / list.length);
    const hottest = list.reduce((a, b) => (b.temp > a.temp ? b : a));
    const windiest = list.reduce((a, b) => (b.wind > a.wind ? b : a));
    const wettest = list.reduce((a, b) => (b.humidity > a.humidity ? b : a));
    return { avg, hottest, windiest, wettest };
  }, [zones, weather]);

  const current = selected ? weather[selected] : null;

  const points = zones.map((z) => ({ ...z, isSel: z.city === selected }));

  return (
    <main className="h-screen bg-black text-slate-300 font-mono flex flex-col overflow-hidden">
      {/* Hidden audio player */}
      <iframe
        ref={audioRef}
        title="audio"
        className="absolute w-px h-px opacity-0 pointer-events-none"
        allow="autoplay"
        src={`https://www.youtube.com/embed/${AUDIO_ID}?enablejsapi=1&loop=1&playlist=${AUDIO_ID}`}
      />

      {/* NAV */}
      <nav className="z-50 h-16 shrink-0 flex items-center justify-between gap-6 px-6 border-b border-white/5 bg-black/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 shrink-0">
          <Shield className="text-emerald-500" size={22} />
          <h1 className="text-xs font-black uppercase tracking-[0.4em] text-white">
            Elite X Monitor
          </h1>
          <span className="hidden md:inline-flex items-center gap-1.5 text-[9px] text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> LIVE
          </span>
        </div>

        <form onSubmit={handleSearch} className="relative w-full max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any city..."
            className="w-full bg-white/[0.05] border border-white/10 rounded-full py-2.5 pl-10 pr-4 text-[11px] uppercase tracking-widest outline-none focus:border-emerald-500 transition-all"
          />
          {searchError && (
            <span className="absolute -bottom-5 left-4 text-[9px] text-red-400 uppercase">
              {searchError}
            </span>
          )}
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowCams((v) => !v)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
              showCams ? "bg-emerald-500/20 border-emerald-500 text-emerald-400" : "bg-white/5 border-white/10 text-slate-500"
            }`}
          >
            {showCams ? <Video size={14} /> : <VideoOff size={14} />}
            <span className="hidden lg:inline">Cams</span>
          </button>
          <button
            onClick={toggleAudio}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
              !isMuted ? "bg-emerald-500/20 border-emerald-500 text-emerald-400" : "bg-white/5 border-white/10 text-slate-500"
            }`}
          >
            {!isMuted ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span className="hidden lg:inline">{!isMuted ? "Audio on" : "Audio off"}</span>
          </button>
          <button
            onClick={() => loadAll(zones)}
            title="Refresh data"
            className="p-2.5 bg-emerald-500/10 text-emerald-500 rounded-xl border border-emerald-500/20 hover:bg-emerald-500 hover:text-black transition-all"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </nav>

      {/* STATS BAR */}
      <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-3 px-6 py-3 border-b border-white/5 bg-black/60">
        <StatCard icon={<Activity size={16} />} label="Zones monitored" value={String(zones.length)} sub={lastUpdate ? `Updated ${lastUpdate.toLocaleTimeString()}` : "Loading..."} />
        <StatCard icon={<Thermometer size={16} />} label="Average temp" value={stats ? `${stats.avg}°C` : "--"} sub="Across all zones" />
        <StatCard icon={<Flame size={16} />} label="Hottest" value={stats ? `${stats.hottest.temp}°C` : "--"} sub={stats?.hottest.city ?? ""} />
        <StatCard icon={<Wind size={16} />} label="Windiest" value={stats ? `${stats.windiest.wind} m/s` : "--"} sub={stats?.windiest.city ?? ""} />
      </section>

      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* LEFT: ZONE LIST */}
        <aside className="hidden md:flex w-[280px] shrink-0 flex-col border-r border-white/5 bg-black/40">
          <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between">
            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest flex items-center gap-2">
              <MapPin size={14} /> Active Zones
            </span>
            <button onClick={resetGrid} className="text-[9px] text-slate-500 hover:text-emerald-400 uppercase tracking-widest">
              Reset
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {zones.map((z) => {
              const w = weather[z.city];
              const active = z.city === selected;
              return (
                <div
                  key={z.city}
                  onClick={() => focusZone(z)}
                  className={`group relative cursor-pointer p-4 rounded-2xl border transition-all ${
                    active ? "bg-emerald-500/10 border-emerald-500/50" : "bg-white/[0.02] border-white/5 hover:border-emerald-500/30"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className={`text-sm font-black uppercase ${active ? "text-emerald-400" : "text-white"}`}>{z.city}</div>
                      <div className="text-[8px] text-slate-600 mt-1 uppercase">{z.type}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-black text-white">{w ? `${w.temp}°` : "--"}</div>
                      <div className="text-[8px] text-slate-500 uppercase capitalize">{w?.desc ?? ""}</div>
                    </div>
                  </div>
                  {z.type === "SEARCH_TARGET" && (
                    <button
                      onClick={(e) => { e.stopPropagation(); removeZone(z.city); }}
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400"
                      title="Remove"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER: GLOBE */}
        <div className="flex-1 relative min-w-0 flex flex-col">
          <div ref={globeBox} className="flex-1 relative min-h-0">
            <div className="absolute inset-0 pointer-events-none z-10" style={{ background: "radial-gradient(circle, transparent 35%, black 100%)" }} />
            <Globe
              ref={globeRef}
              width={size.w}
              height={size.h}
              onGlobeReady={onGlobeReady}
              globeImageUrl="//unpkg.com/three-globe/example/img/earth-night.jpg"
              backgroundColor="rgba(0,0,0,0)"
              pointsData={points}
              pointLat="lat"
              pointLng="lng"
              pointAltitude={(d: object) => ((d as { isSel: boolean }).isSel ? 0.12 : 0.04)}
              pointRadius={(d: object) => ((d as { isSel: boolean }).isSel ? 0.7 : 0.45)}
              pointColor={(d: object) => ((d as { isSel: boolean }).isSel ? "#34d399" : "#10b981")}
              onPointClick={(d: object) => focusZone(d as Zone)}
              ringsData={points.filter((p) => p.isSel)}
              ringLat="lat"
              ringLng="lng"
              ringColor={() => "#10b981"}
              ringMaxRadius={5}
              ringPropagationSpeed={2}
              ringRepeatPeriod={1200}
              labelsData={points}
              labelLat="lat"
              labelLng="lng"
              labelText="city"
              labelSize={1.1}
              labelDotRadius={0}
              labelColor={() => "rgba(255,255,255,0.85)"}
              labelAltitude={0.06}
              onLabelClick={(d: object) => focusZone(d as Zone)}
            />
          </div>

          {/* CAMERA STRIP (optional) */}
          {showCams && (
            <div className="shrink-0 h-36 border-t border-white/5 bg-black/70 overflow-x-auto flex gap-3 p-3">
              {VIDEOS.map((id, i) => (
                <div key={id} className="relative h-full aspect-video shrink-0 rounded-xl overflow-hidden border border-white/10">
                  <iframe
                    title={`cam-${i}`}
                    src={`https://www.youtube.com/embed/${id}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}`}
                    className="w-full h-full pointer-events-none opacity-70"
                  />
                  <span className="absolute bottom-2 left-2 text-[8px] font-black text-emerald-400 bg-black/60 px-2 py-0.5 rounded">
                    CAM_{i + 1}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: DETAIL PANEL */}
        <aside className="hidden lg:flex w-[300px] shrink-0 flex-col border-l border-white/5 bg-black/40">
          <div className="px-5 py-4 border-b border-white/5 text-[10px] font-black text-emerald-500 uppercase tracking-widest">
            Zone Intel
          </div>
          {current ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <h2 className="text-2xl font-black text-white uppercase">{current.city}</h2>
                <p className="text-[10px] text-slate-500 uppercase capitalize mt-1">{current.desc}</p>
                <div className="mt-4 flex items-end gap-3">
                  <span className="text-5xl font-black text-white">{current.temp}°</span>
                  <span className="text-[10px] text-slate-500 uppercase pb-2">Feels {current.feels}°C</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Metric icon={<Wind size={14} />} label="Wind" value={`${current.wind} m/s`} />
                <Metric icon={<Droplets size={14} />} label="Humidity" value={`${current.humidity}%`} />
                <Metric icon={<Gauge size={14} />} label="Pressure" value={`${current.pressure} hPa`} />
                <Metric icon={<Eye size={14} />} label="Visibility" value={`${current.vis} km`} />
                <Metric icon={<Sunrise size={14} />} label="Sunrise" value={fmtTime(current.sunrise)} />
                <Metric icon={<Sunset size={14} />} label="Sunset" value={fmtTime(current.sunset)} />
              </div>

              <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                <div className="text-[9px] text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <CloudRain size={12} /> Air Quality
                </div>
                {current.aqi ? (
                  <div className={`mt-2 text-lg font-black ${AQI_COLORS[current.aqi]}`}>
                    {AQI_LABELS[current.aqi]} <span className="text-[10px] text-slate-500">({current.aqi}/5)</span>
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-slate-600">No data</div>
                )}
              </div>

              <div className="text-[9px] text-slate-600 uppercase">
                {current.lat.toFixed(2)}°, {current.lng.toFixed(2)}°
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-[10px] text-slate-600 uppercase tracking-widest leading-relaxed">
              Select a zone from the list or click a pin on the globe to see live conditions.
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

function StatCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.02] px-4 py-3">
      <div className="flex items-center gap-2 text-[9px] text-slate-500 uppercase tracking-widest">
        <span className="text-emerald-500">{icon}</span>
        {label}
      </div>
      <div className="mt-1 text-xl font-black text-white">{value}</div>
      <div className="text-[9px] text-slate-600 uppercase truncate">{sub}</div>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <div className="flex items-center gap-1.5 text-[9px] text-slate-500 uppercase tracking-widest">
        <span className="text-emerald-500">{icon}</span>
        {label}
      </div>
      <div className="mt-1 text-sm font-black text-white">{value}</div>
    </div>
  );
}
