export interface WeatherDay {
	date: string;
	code: number;
	label: string;
	icon: string;
	tempMax: number;
	tempMin: number;
	precipProb: number;
}

export interface WeatherPayload {
	cityName: string;
	latitude: number;
	longitude: number;
	fetchedAt: string;
	current: {
		temperature: number;
		apparentTemperature: number;
		humidity: number;
		windSpeed: number;
		code: number;
		label: string;
		icon: string;
	};
	daily: WeatherDay[];
}

export function describeWeatherCode(code: number): { label: string; icon: string } {
	if (code === 0) return { label: "快晴", icon: "☀️" };
	if (code === 1) return { label: "晴れ", icon: "🌤️" };
	if (code === 2) return { label: "一部曇り", icon: "⛅" };
	if (code === 3) return { label: "曇り", icon: "☁️" };
	if (code === 45 || code === 48) return { label: "霧", icon: "🌫️" };
	if (code >= 51 && code <= 57) return { label: "霧雨", icon: "🌦️" };
	if (code >= 61 && code <= 67) return { label: "雨", icon: "🌧️" };
	if (code >= 71 && code <= 77) return { label: "雪", icon: "❄️" };
	if (code >= 80 && code <= 82) return { label: "にわか雨", icon: "🌦️" };
	if (code >= 85 && code <= 86) return { label: "雪・吹雪", icon: "🌨️" };
	if (code >= 95) return { label: "雷雨", icon: "⛈️" };
	return { label: "不明", icon: "🌡️" };
}

interface OpenMeteoForecastResponse {
	current?: {
		temperature_2m?: number;
		apparent_temperature?: number;
		relative_humidity_2m?: number;
		wind_speed_10m?: number;
		weather_code?: number;
	};
	daily?: {
		time?: string[];
		weather_code?: number[];
		temperature_2m_max?: number[];
		temperature_2m_min?: number[];
		precipitation_probability_max?: number[];
	};
}

export async function fetchWeatherForecast(
	cityName: string,
	latitude: number,
	longitude: number,
): Promise<WeatherPayload> {
	const params = new URLSearchParams({
		latitude: latitude.toFixed(4),
		longitude: longitude.toFixed(4),
		current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
		daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
		timezone: "Asia/Tokyo",
		forecast_days: "7",
	});

	const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
	const response = await fetch(url, {
		headers: { "User-Agent": "MyPersonalHub-CloudflareWorker/1.0" },
		cf: { cacheTtl: 900, cacheEverything: true },
	});

	if (!response.ok) {
		throw new Error(`Open-Meteo returned HTTP ${response.status}`);
	}

	const data = (await response.json()) as OpenMeteoForecastResponse;
	const currentCode = data.current?.weather_code ?? 0;
	const currentDesc = describeWeatherCode(currentCode);

	const times = data.daily?.time ?? [];
	const codes = data.daily?.weather_code ?? [];
	const maxTemps = data.daily?.temperature_2m_max ?? [];
	const minTemps = data.daily?.temperature_2m_min ?? [];
	const precip = data.daily?.precipitation_probability_max ?? [];

	const daily: WeatherDay[] = times.map((date, idx) => {
		const code = codes[idx] ?? 0;
		const desc = describeWeatherCode(code);
		return {
			date,
			code,
			label: desc.label,
			icon: desc.icon,
			tempMax: Math.round((maxTemps[idx] ?? 0) * 10) / 10,
			tempMin: Math.round((minTemps[idx] ?? 0) * 10) / 10,
			precipProb: precip[idx] ?? 0,
		};
	});

	return {
		cityName,
		latitude,
		longitude,
		fetchedAt: new Date().toISOString(),
		current: {
			temperature: Math.round((data.current?.temperature_2m ?? 0) * 10) / 10,
			apparentTemperature: Math.round((data.current?.apparent_temperature ?? 0) * 10) / 10,
			humidity: data.current?.relative_humidity_2m ?? 0,
			windSpeed: Math.round((data.current?.wind_speed_10m ?? 0) * 10) / 10,
			code: currentCode,
			label: currentDesc.label,
			icon: currentDesc.icon,
		},
		daily,
	};
}

export interface GeocodingResult {
	name: string;
	admin1?: string;
	country?: string;
	latitude: number;
	longitude: number;
}

export async function searchCities(query: string): Promise<GeocodingResult[]> {
	const trimmed = query.trim();
	if (!trimmed) return [];
	const params = new URLSearchParams({
		name: trimmed,
		count: "6",
		language: "ja",
		format: "json",
	});
	const response = await fetch(
		`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
		{
			headers: { "User-Agent": "MyPersonalHub-CloudflareWorker/1.0" },
			cf: { cacheTtl: 3600, cacheEverything: true },
		},
	);
	if (!response.ok) {
		throw new Error(`Geocoding returned HTTP ${response.status}`);
	}
	const body = (await response.json()) as {
		results?: Array<{
			name: string;
			admin1?: string;
			country?: string;
			latitude: number;
			longitude: number;
		}>;
	};
	return (body.results ?? []).map((r) => ({
		name: r.name,
		admin1: r.admin1,
		country: r.country,
		latitude: r.latitude,
		longitude: r.longitude,
	}));
}
