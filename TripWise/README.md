# TripWise — Smart Travel Planner

A responsive single-page travel planning application built with HTML, CSS and vanilla JavaScript.

## Run locally
1. Extract the ZIP file.
2. Open the `TripWise` folder in VS Code.
3. Start `index.html` using the VS Code Live Server extension (recommended), or open it in a modern browser.
4. An internet connection is required for destination search, weather and exchange-rate APIs.

## Files
- `index.html` — page structure
- `style.css` — responsive styling and dark theme
- `script.js` — application state, API calls, DOM rendering, validation and LocalStorage

## APIs
- Open-Meteo Geocoding API: https://open-meteo.com/en/docs/geocoding-api
- Open-Meteo Weather API: https://open-meteo.com/en/docs
- Frankfurter API: https://www.frankfurter.dev/

No API keys are required for the endpoints used here.

## Implemented features
- Debounced destination search with request cancellation
- Current weather, humidity, wind, rain probability, sunrise/sunset and 7-day forecast
- Destination timezone, local time and coordinates
- Currency converter with input validation
- Create, edit, delete and duplicate saved trips
- Add, edit, delete and filter itinerary activities
- Activity time overlap detection
- Trip budget and spend summary
- Two-destination weather comparison
- LocalStorage persistence and invalid-data recovery
- Loading, empty and error states with retry
- Responsive layout and dark mode

## Notes / limitations
- Trip information is stored in the current browser only; it is not synced between devices.
- Currency conversion depends on the currencies currently supported by Frankfurter.
- Weather and exchange rates require an internet connection.
- This is a front-end-only project; it does not include login, booking or payment functionality.
