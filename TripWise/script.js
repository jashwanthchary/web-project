const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const STORAGE_KEY = "tripwise_data_v1";
const state = {
  view: "dashboard", destination: null, weather: null, trips: [], activeTripId: null,
  editingTripId: null, editingActivityId: null, searchTimer: null, searchController: null,
  theme: "light", toastTimer: null
};

function safeLoad() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    state.trips = Array.isArray(saved.trips) ? saved.trips : [];
    state.activeTripId = saved.activeTripId || (state.trips[0] && state.trips[0].id) || null;
    state.theme = saved.theme === "dark" ? "dark" : "light";
  } catch (error) {
    console.warn("TripWise storage was invalid; starting with empty data.", error);
    state.trips = []; state.activeTripId = null; state.theme = "light";
  }
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({trips:state.trips,activeTripId:state.activeTripId,theme:state.theme})); }
  catch (error) { toast("Could not save data. Browser storage may be full."); }
}
function activeTrip() { return state.trips.find(t => t.id === state.activeTripId) || null; }
function id() { return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
function escapeHTML(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function showView(view) {
  state.view = view;
  $$(".view").forEach(el => el.classList.add("hidden"));
  const target = document.getElementById(view + "View"); if (target) target.classList.remove("hidden");
  $$(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  if (view === "trips") renderTrips();
  if (view === "itinerary") renderItinerary();
  if (view === "dashboard") renderSnapshot();
}
function weatherLabel(code) {
  if (code === 0) return ["Clear sky","☀"];
  if ([1,2].includes(code)) return ["Mainly clear","🌤"];
  if (code === 3) return ["Overcast","☁"];
  if ([45,48].includes(code)) return ["Foggy","🌫"];
  if ([51,53,55,56,57].includes(code)) return ["Drizzle","🌦"];
  if ([61,63,65,66,67,80,81,82].includes(code)) return ["Rain","🌧"];
  if ([71,73,75,77,85,86].includes(code)) return ["Snow","❄"];
  if ([95,96,99].includes(code)) return ["Thunderstorm","⛈"];
  return ["Mixed conditions","🌥"];
}
async function fetchJSON(url, signal) {
  const response = await fetch(url, {signal});
  if (!response.ok) throw new Error("Request failed (" + response.status + ")");
  return response.json();
}
async function searchCities(query, resultsElement) {
  if (query.trim().length < 2) { resultsElement.innerHTML = ""; return; }
  if (state.searchController) state.searchController.abort();
  state.searchController = new AbortController();
  resultsElement.innerHTML = '<div class="loading-inline">Searching destinations…</div>';
  try {
    const data = await fetchJSON("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(query.trim()) + "&count=8&language=en&format=json", state.searchController.signal);
    const places = data.results || [];
    if (!places.length) { resultsElement.innerHTML = '<div class="loading-inline">No destinations found. Try another city name.</div>'; return; }
    resultsElement.innerHTML = places.map((p,i) => `<button class="result-item" data-place-index="${i}" data-result-set="${resultsElement.id}"><span><strong>${escapeHTML(p.name)}${p.admin1 ? ", " + escapeHTML(p.admin1) : ""}</strong><small>${escapeHTML(p.country || "Unknown country")} · ${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}</small></span><b>↗</b></button>`).join("");
    resultsElement._places = places;
  } catch (error) {
    if (error.name === "AbortError") return;
    resultsElement.innerHTML = '<div class="loading-inline">Could not search destinations. Check your connection and try again.</div>';
  }
}
function setupSearch(inputSelector, resultsSelector) {
  const input = $(inputSelector), results = $(resultsSelector);
  input.addEventListener("input", () => {
    clearTimeout(state.searchTimer);
    const query = input.value;
    state.searchTimer = setTimeout(() => searchCities(query, results), 450);
  });
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); searchCities(input.value, results); } });
  results.addEventListener("click", e => {
    const button = e.target.closest("[data-place-index]"); if (!button) return;
    const place = results._places?.[Number(button.dataset.placeIndex)]; if (place) selectDestination(place);
  });
}
async function selectDestination(place) {
  state.destination = place; state.weather = null;
  $("#welcomePanel").classList.add("hidden"); $("#destinationDashboard").classList.remove("hidden");
  $("#searchResults").classList.add("hidden"); $("#searchResults").innerHTML = "";
  $("#destinationName").textContent = place.name;
  $("#destinationMeta").textContent = [place.admin1,place.country].filter(Boolean).join(", ");
  $("#timezoneValue").textContent = place.timezone || "Not available";
  $("#coordinatesValue").textContent = place.latitude.toFixed(4) + ", " + place.longitude.toFixed(4);
  $("#populationValue").textContent = place.population ? Number(place.population).toLocaleString() : "Not available";
  $("#countryValue").textContent = place.country || "—";
  $("#weatherLoading").classList.remove("hidden"); $("#weatherError").classList.add("hidden");
  showView("dashboard");
  await loadWeather();
}
async function loadWeather() {
  if (!state.destination) return;
  const p = state.destination;
  $("#weatherLoading").classList.remove("hidden"); $("#weatherError").classList.add("hidden");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&hourly=precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=7`;
  try {
    const data = await fetchJSON(url);
    state.weather = data;
    const current = data.current, daily = data.daily;
    const [label,emoji] = weatherLabel(current.weather_code);
    $("#weatherEmoji").textContent = emoji; $("#weatherCondition").textContent = label;
    $("#currentTemp").textContent = Math.round(current.temperature_2m) + "°";
    $("#feelsLike").textContent = "Feels like " + Math.round(current.apparent_temperature) + "°C";
    $("#windValue").textContent = Math.round(current.wind_speed_10m) + " km/h";
    $("#humidityValue").textContent = current.relative_humidity_2m + "%";
    $("#rainValue").textContent = (daily.precipitation_probability_max[0] ?? 0) + "%";
    $("#sunriseValue").textContent = daily.sunrise[0].slice(11,16);
    $("#sunsetValue").textContent = daily.sunset[0].slice(11,16);
    $("#localTimeValue").textContent = new Intl.DateTimeFormat("en-IN",{timeZone:p.timezone || "UTC",hour:"2-digit",minute:"2-digit",hour12:true}).format(new Date());
    $("#forecastGrid").innerHTML = daily.time.map((date,i) => {
      const [text,icon] = weatherLabel(daily.weather_code[i]);
      const day = new Date(date + "T12:00:00").toLocaleDateString("en-US",{weekday:"short"});
      return `<article class="forecast-card"><div class="forecast-day">${day}</div><div class="forecast-icon">${icon}</div><div class="forecast-temp">${Math.round(daily.temperature_2m_max[i])}° / ${Math.round(daily.temperature_2m_min[i])}°</div><div class="forecast-rain">☂ ${daily.precipitation_probability_max[i] ?? 0}% rain</div></article>`;
    }).join("");
  } catch (error) {
    $("#weatherError").innerHTML = `Weather information could not be loaded. <button class="mini-button" id="retryWeatherBtn">Retry</button>`;
    $("#weatherError").classList.remove("hidden");
  } finally { $("#weatherLoading").classList.add("hidden"); }
}
function renderSnapshot() {
  const el = $("#tripSnapshot");
  if (!state.trips.length) { el.innerHTML = '<div class="empty-state"><strong>No trips planned yet</strong>Create a trip to start organising your next adventure.</div>'; return; }
  el.innerHTML = state.trips.slice(0,3).map(t => `<article class="snapshot-card"><strong>${escapeHTML(t.name)}</strong><span>⌖ ${escapeHTML(t.destination)} · ${formatDate(t.startDate)} – ${formatDate(t.endDate)}</span></article>`).join("");
}
function formatDate(date) { if (!date) return "Date not set"; return new Date(date+"T12:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}); }
function openTripModal(trip=null) {
  state.editingTripId = trip?.id || null;
  $("#modalTitle").textContent = trip ? "Edit trip" : "Create a trip";
  $("#tripName").value = trip?.name || ""; $("#tripDestination").value = trip?.destination || state.destination?.name || "";
  $("#tripStart").value = trip?.startDate || ""; $("#tripEnd").value = trip?.endDate || "";
  $("#tripBudget").value = trip?.budget ?? ""; $("#tripNotes").value = trip?.notes || "";
  $("#tripFormError").textContent = ""; $("#modalBackdrop").classList.remove("hidden");
}
function closeTripModal() { $("#modalBackdrop").classList.add("hidden"); }
$("#tripForm").addEventListener("submit", e => {
  e.preventDefault();
  const name=$("#tripName").value.trim(), destination=$("#tripDestination").value.trim(), startDate=$("#tripStart").value, endDate=$("#tripEnd").value, budget=Number($("#tripBudget").value || 0);
  if (!name || !destination || !startDate || !endDate) { $("#tripFormError").textContent="Please complete all required fields."; return; }
  if (endDate < startDate) { $("#tripFormError").textContent="End date cannot be before start date."; return; }
  if (budget < 0) { $("#tripFormError").textContent="Budget cannot be negative."; return; }
  if (state.editingTripId) {
    const trip=state.trips.find(t=>t.id===state.editingTripId);
    Object.assign(trip,{name,destination,startDate,endDate,budget,notes:$("#tripNotes").value.trim()});
    toast("Trip updated.");
  } else {
    const trip={id:id(),name,destination,startDate,endDate,budget,notes:$("#tripNotes").value.trim(),activities:[],createdAt:new Date().toISOString()};
    state.trips.unshift(trip); state.activeTripId=trip.id; toast("Trip saved.");
  }
  persist(); closeTripModal(); updateUI();
});
function renderTrips() {
  $("#tripCount").textContent=state.trips.length;
  const el=$("#savedTripsGrid");
  if (!state.trips.length) { el.innerHTML='<div class="empty-state"><strong>Your travel story starts here</strong>You have not created any trips yet.<br><br><button class="button button-primary" id="emptyCreateTrip">＋ Create your first trip</button></div>'; return; }
  el.innerHTML=state.trips.map(t=>`<article class="trip-card"><div class="trip-card-top"><span class="trip-symbol">✈</span><span class="small muted">${t.activities?.length || 0} activities</span></div><h3>${escapeHTML(t.name)}</h3><p>⌖ ${escapeHTML(t.destination)}</p><div class="trip-card-meta"><span>${formatDate(t.startDate)} – ${formatDate(t.endDate)}</span><strong>₹${Number(t.budget||0).toLocaleString("en-IN")}</strong></div><div class="trip-card-actions"><button class="button button-primary" data-trip-action="open" data-id="${t.id}">Open</button><button class="mini-button" data-trip-action="edit" data-id="${t.id}">Edit</button><button class="mini-button" data-trip-action="duplicate" data-id="${t.id}">Copy</button><button class="mini-button" data-trip-action="delete" data-id="${t.id}">Delete</button></div></article>`).join("");
}
function updateUI() { $("#tripCount").textContent=state.trips.length; renderSnapshot(); if(state.view==="trips")renderTrips(); if(state.view==="itinerary")renderItinerary(); }
$("#savedTripsGrid").addEventListener("click",e=>{
  if(e.target.id==="emptyCreateTrip"){openTripModal();return;}
  const btn=e.target.closest("[data-trip-action]");if(!btn)return;
  const trip=state.trips.find(t=>t.id===btn.dataset.id);if(!trip)return;
  const action=btn.dataset.tripAction;
  if(action==="open"){state.activeTripId=trip.id;persist();showView("itinerary");}
  if(action==="edit")openTripModal(trip);
  if(action==="duplicate"){const copy=JSON.parse(JSON.stringify(trip));copy.id=id();copy.name+=" (Copy)";copy.createdAt=new Date().toISOString();state.trips.unshift(copy);persist();renderTrips();updateUI();toast("Trip duplicated.");}
  if(action==="delete"&&confirm(`Delete "${trip.name}"? This cannot be undone.`)){state.trips=state.trips.filter(t=>t.id!==trip.id);if(state.activeTripId===trip.id)state.activeTripId=state.trips[0]?.id||null;persist();renderTrips();updateUI();toast("Trip deleted.");}
});
function openActivityModal(activity=null) {
  const trip=activeTrip();
  if(!trip){toast("Create or open a trip before adding activities.");openTripModal();return;}
  state.editingActivityId=activity?.id||null;
  $("#activityModalTitle").textContent=activity?"Edit activity":"Add an activity";
  $("#activityTitle").value=activity?.title||"";$("#activityLocation").value=activity?.location||trip.destination;
  $("#activityDate").value=activity?.date||trip.startDate;$("#activityCategory").value=activity?.category||"Sightseeing";
  $("#activityStart").value=activity?.start||"09:00";$("#activityEnd").value=activity?.end||"10:00";
  $("#activityCost").value=activity?.cost??0;$("#activityNotes").value=activity?.notes||"";
  $("#activityFormError").textContent="";$("#activityBackdrop").classList.remove("hidden");
}
function closeActivityModal(){$("#activityBackdrop").classList.add("hidden");}
$("#activityForm").addEventListener("submit",e=>{
  e.preventDefault();const trip=activeTrip();if(!trip)return;
  const activity={id:state.editingActivityId||id(),title:$("#activityTitle").value.trim(),location:$("#activityLocation").value.trim(),date:$("#activityDate").value,category:$("#activityCategory").value,start:$("#activityStart").value,end:$("#activityEnd").value,cost:Number($("#activityCost").value||0),notes:$("#activityNotes").value.trim()};
  if(!activity.title||!activity.location||!activity.date||!activity.start||!activity.end){$("#activityFormError").textContent="Please complete the required fields.";return;}
  if(activity.end<=activity.start){$("#activityFormError").textContent="End time must be later than start time.";return;}
  if(activity.cost<0){$("#activityFormError").textContent="Estimated cost cannot be negative.";return;}
  if(activity.date<trip.startDate||activity.date>trip.endDate){$("#activityFormError").textContent="Activity date must be within the trip dates.";return;}
  const overlap=(trip.activities||[]).find(a=>a.id!==activity.id&&a.date===activity.date&&activity.start<a.end&&activity.end>a.start);
  if(overlap){$("#activityFormError").textContent=`This overlaps with "${overlap.title}" (${overlap.start}–${overlap.end}). Choose another time.`;return;}
  trip.activities=trip.activities||[];
  if(state.editingActivityId){const index=trip.activities.findIndex(a=>a.id===state.editingActivityId);trip.activities[index]=activity;toast("Activity updated.");}
  else{trip.activities.push(activity);toast("Activity added.");}
  persist();closeActivityModal();renderItinerary();renderSnapshot();
});
function renderItinerary(){
  const trip=activeTrip();const banner=$("#activeTripBanner");
  if(!trip){banner.innerHTML="No active trip. <button class='text-button' id='makeTripLink'>Create a trip →</button>";$("#activityList").innerHTML='<div class="empty-state"><strong>No trip selected</strong>Create a trip before building an itinerary.</div>';$("#itinerarySummary").innerHTML="";return;}
  banner.innerHTML=`<strong>${escapeHTML(trip.name)}</strong> · ${escapeHTML(trip.destination)} · ${formatDate(trip.startDate)} – ${formatDate(trip.endDate)} <button class="text-button" id="changeTripLink">Change trip</button>`;
  let activities=[...(trip.activities||[])];
  const date=$("#dateFilter").value,category=$("#categoryFilter").value;
  if(date)activities=activities.filter(a=>a.date===date);if(category!=="all")activities=activities.filter(a=>a.category===category);
  activities.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  const total=(trip.activities||[]).reduce((sum,a)=>sum+Number(a.cost||0),0),budget=Number(trip.budget||0),remaining=budget-total;
  $("#itinerarySummary").innerHTML=`<div class="stat-card"><span>ACTIVITIES</span><strong>${(trip.activities||[]).length}</strong></div><div class="stat-card"><span>TOTAL ESTIMATED SPEND</span><strong>₹${total.toLocaleString("en-IN")}</strong></div><div class="stat-card"><span>BUDGET REMAINING</span><strong>₹${remaining.toLocaleString("en-IN")}</strong><div class="budget-bar"><span style="width:${budget?Math.min(100,total/budget*100):0}%"></span></div></div>`;
  if(!activities.length){$("#activityList").innerHTML='<div class="empty-state"><strong>No activities found</strong>Add an activity or change your filters.</div>';return;}
  $("#activityList").innerHTML=activities.map(a=>`<article class="activity-card"><div class="activity-time"><strong>${escapeHTML(a.start)}</strong><span>to ${escapeHTML(a.end)}</span></div><div class="activity-info"><h4>${escapeHTML(a.title)}</h4><p>⌖ ${escapeHTML(a.location)} · ${formatDate(a.date)} · ₹${Number(a.cost||0).toLocaleString("en-IN")}</p><span class="category-tag">${escapeHTML(a.category)}</span>${a.notes?`<p>${escapeHTML(a.notes)}</p>`:""}</div><div class="activity-actions"><button class="mini-button" data-activity-action="edit" data-id="${a.id}">Edit</button><button class="mini-button" data-activity-action="delete" data-id="${a.id}">Delete</button></div></article>`).join("");
}
$("#activityList").addEventListener("click",e=>{const btn=e.target.closest("[data-activity-action]");if(!btn)return;const trip=activeTrip();const activity=trip?.activities.find(a=>a.id===btn.dataset.id);if(!activity)return;if(btn.dataset.activityAction==="edit")openActivityModal(activity);else if(confirm(`Delete "${activity.title}"?`)){trip.activities=trip.activities.filter(a=>a.id!==activity.id);persist();renderItinerary();renderSnapshot();toast("Activity deleted.");}});
async function getPlaceByName(name){const data=await fetchJSON("https://geocoding-api.open-meteo.com/v1/search?name="+encodeURIComponent(name)+"&count=1&language=en&format=json");if(!data.results?.length)throw new Error("Could not find "+name);return data.results[0];}
async function getWeatherForPlace(place){const url=`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7`;return fetchJSON(url);}
$("#compareBtn").addEventListener("click",async()=>{
  const one=$("#compareOne").value.trim(),two=$("#compareTwo").value.trim(),out=$("#compareOutput");
  if(!one||!two){out.innerHTML='<div class="notice notice-error">Enter both destination names.</div>';return;}
  if(one.toLowerCase()===two.toLowerCase()){out.innerHTML='<div class="notice notice-error">Choose two different destinations.</div>';return;}
  out.innerHTML='<div class="notice">Loading both destinations…</div>';$("#compareBtn").disabled=true;
  try{
    const [p1,p2]=await Promise.all([getPlaceByName(one),getPlaceByName(two)]);
    const [w1,w2]=await Promise.all([getWeatherForPlace(p1),getWeatherForPlace(p2)]);
    const card=(p,w)=>{const [label,icon]=weatherLabel(w.current.weather_code);return `<article class="panel compare-place"><div class="eyebrow">${escapeHTML(p.country||"DESTINATION")}</div><h3>${escapeHTML(p.name)}</h3><div class="current-weather"><span class="weather-emoji">${icon}</span><strong class="temperature">${Math.round(w.current.temperature_2m)}°</strong></div><div class="compare-metric"><span>Condition</span><strong>${label}</strong></div><div class="compare-metric"><span>Rain probability</span><strong>${w.daily.precipitation_probability_max[0]??0}%</strong></div><div class="compare-metric"><span>Timezone</span><strong>${escapeHTML(p.timezone||"—")}</strong></div><div class="compare-metric"><span>Coordinates</span><strong>${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}</strong></div><div class="compare-metric"><span>7-day high average</span><strong>${Math.round(w.daily.temperature_2m_max.reduce((a,b)=>a+b,0)/7)}°C</strong></div></article>`;};
    out.innerHTML=`<div class="compare-result-grid">${card(p1,w1)}${card(p2,w2)}</div>`;
  }catch(error){out.innerHTML='<div class="notice notice-error">Could not compare these destinations. Check the names or your internet connection and try again.</div>';}
  finally{$("#compareBtn").disabled=false;}
});
async function convertCurrency(amount,from,to){
  if(from===to)return {rate:1,result:amount,date:new Date().toISOString().slice(0,10)};
  const data=await fetchJSON(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`);
  const rate=data.rates?.[to];if(!rate)throw new Error("Currency pair is not supported.");
  return {rate,result:amount*rate,date:data.date};
}
function applyTheme(){document.body.classList.toggle("dark",state.theme==="dark");$("#themeBtn").textContent=state.theme==="dark"?"☀":"☾";persist();}
$$("[data-view]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.view)));
setupSearch("#searchInput","#searchResults");setupSearch("#searchInputSecondary","#secondaryResults");
$("#searchForm").addEventListener("submit",e=>{e.preventDefault();const q=$("#searchInput").value.trim();if(q.length<2){toast("Enter at least two characters.");return;}showView("dashboard");$("#searchResults").classList.remove("hidden");searchCities(q,$("#searchResults"));});
$("#searchFormSecondary").addEventListener("submit",e=>{e.preventDefault();const q=$("#searchInputSecondary").value.trim();if(q.length<2){toast("Enter at least two characters.");return;}searchCities(q,$("#secondaryResults"));});
$("#newTripBtn").addEventListener("click",()=>openTripModal());$("#createTripFromTrips").addEventListener("click",()=>openTripModal());$("#saveCurrentTripBtn").addEventListener("click",()=>openTripModal());
$("#closeModalBtn").addEventListener("click",closeTripModal);$("#cancelTripBtn").addEventListener("click",closeTripModal);
$("#addActivityBtn").addEventListener("click",()=>openActivityModal());$("#closeActivityModalBtn").addEventListener("click",closeActivityModal);$("#cancelActivityBtn").addEventListener("click",closeActivityModal);
$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeTripModal();});$("#activityBackdrop").addEventListener("click",e=>{if(e.target.id==="activityBackdrop")closeActivityModal();});
$("#refreshWeatherBtn").addEventListener("click",loadWeather);$("#weatherError").addEventListener("click",e=>{if(e.target.id==="retryWeatherBtn")loadWeather();});
$("#dateFilter").addEventListener("change",renderItinerary);$("#categoryFilter").addEventListener("change",renderItinerary);$("#clearFiltersBtn").addEventListener("click",()=>{$("#dateFilter").value="";$("#categoryFilter").value="all";renderItinerary();});
$("#activeTripBanner").addEventListener("click",e=>{if(e.target.id==="makeTripLink")openTripModal();if(e.target.id==="changeTripLink")showView("trips");});
$("#themeBtn").addEventListener("click",()=>{state.theme=state.theme==="dark"?"light":"dark";applyTheme();});$("#settingsThemeBtn").addEventListener("click",()=>{state.theme=state.theme==="dark"?"light":"dark";applyTheme();toast("Theme updated.");});
$("#clearDataBtn").addEventListener("click",()=>{if(confirm("Delete all saved trips and local preferences?")){state.trips=[];state.activeTripId=null;persist();updateUI();toast("Local data cleared.");}});
$("#refreshWeatherBtn").title="Fetch the latest weather information";
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeTripModal();closeActivityModal();}});
function init(){safeLoad();applyTheme();showView("dashboard");updateUI();if(state.activeTripId&&!state.trips.some(t=>t.id===state.activeTripId))state.activeTripId=state.trips[0]?.id||null;}
init();

/* Currency conversion helper is available for the currency feature.
   This small panel is injected into the dashboard once the app starts. */
const currencyPanel=document.createElement("section");
currencyPanel.className="section-block";
currencyPanel.innerHTML=`<div class="section-heading"><div><div class="eyebrow">MONEY, MADE SIMPLE</div><h3>Currency converter</h3></div><span class="muted small">Live exchange rate · Frankfurter</span></div><div class="panel currency-panel"><form id="currencyForm" class="currency-form"><label>Amount<input id="currencyAmount" type="number" min="0.01" step="any" value="10000" required></label><label>From<select id="currencyFrom"><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option><option>JPY</option><option>AUD</option><option>CAD</option><option>SGD</option></select></label><label>To<select id="currencyTo"><option>EUR</option><option>INR</option><option>USD</option><option>GBP</option><option>JPY</option><option>AUD</option><option>CAD</option><option>SGD</option></select></label><button class="button button-primary" id="currencyConvertBtn">Convert</button></form><div id="currencyResult" class="currency-result muted">Enter an amount and convert to see the latest available rate.</div></div>`;
$("#dashboardView").insertBefore(currencyPanel,$("#dashboardView").querySelector(".lower-heading"));
$("#currencyForm").addEventListener("submit",async e=>{
  e.preventDefault();const amount=Number($("#currencyAmount").value),from=$("#currencyFrom").value,to=$("#currencyTo").value,button=$("#currencyConvertBtn"),result=$("#currencyResult");
  if(!Number.isFinite(amount)||amount<=0){result.textContent="Enter an amount greater than zero.";return;}
  if(from===to){result.textContent="Choose two different currencies.";return;}
  button.disabled=true;button.textContent="Converting…";result.textContent="Fetching exchange rate…";
  try{const data=await convertCurrency(amount,from,to);result.innerHTML=`<strong>${amount.toLocaleString("en-IN")} ${from} = ${data.result.toLocaleString("en-IN",{maximumFractionDigits:2})} ${to}</strong><span>  ·  1 ${from} = ${data.rate.toFixed(5)} ${to}  ·  Rate date: ${data.date}</span>`;}
  catch(error){result.textContent="Currency conversion failed. Please check your connection or try another currency pair.";}
  finally{button.disabled=false;button.textContent="Convert";}
});
