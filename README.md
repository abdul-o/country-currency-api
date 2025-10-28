🌍 Country Currency & Exchange API

A RESTful API that fetches global country data, matches currencies with real-time exchange rates, computes estimated GDP, stores data in a database, and generates a summary image.

This project was built as part of the Backend Stage 2 Internship Task.

🚀 Features

Fetch and cache all countries with:

Name, capital, region, population, flag

Currency code and exchange rate

Estimated GDP (population × random 1000–2000 ÷ exchange rate)

Database caching (SQLite locally / MySQL in production)

Automatic refresh from external APIs

CRUD operations on countries

Filters and sorting (?region=Africa, ?currency=NGN, ?sort=gdp_desc)

Status endpoint with total countries and last refresh time

Summary image generation showing top 5 GDP countries

🧩 API Endpoints
Method	Endpoint	Description
POST	/countries/refresh	Fetch all countries & exchange rates, store or update them in DB
GET	/countries	Get all countries (supports filters and sorting)
GET	/countries/:name	Get one country by name
DELETE	/countries/:name	Delete a country record
GET	/status	Get total countries & last refresh timestamp
GET	/countries/image	Serve summary image (top 5 GDP countries)
🧠 Example Queries
Example	URL
Filter by region	/countries?region=Africa
Filter by currency	/countries?currency=USD
Sort by GDP descending	/countries?sort=gdp_desc
⚙️ Technologies Used

Node.js / Express — RESTful API framework

Knex.js — SQL query builder

SQLite / MySQL — database

Axios — external API requests

Sharp — image generation

Dotenv — environment variable configuration

🛠️ Setup Instructions
1️⃣ Clone the repository
git clone https://github.com/<your-username>/country-currency-api.git
cd country-currency-api

2️⃣ Install dependencies
npm install

3️⃣ Configure Environment Variables

Create a .env file in the project root:

NODE_ENV=development
PORT=3000
DB_CLIENT=sqlite3
EXTERNAL_TIMEOUT_MS=8000


🧠 For production (MySQL):

DB_CLIENT=mysql
DB_HOST=your-host
DB_USER=your-user
DB_PASSWORD=your-password
DB_NAME=countries_db

4️⃣ Run database migrations
npx knex migrate:latest --knexfile ./knexfile.js


This creates the countries table in your database.

5️⃣ Start the server
node index.js


You should see:

Server listening on port 3000

🌐 Local Testing
🪄 Refresh countries and cache them
curl -X POST http://localhost:3000/countries/refresh

🌍 Get all countries
curl http://localhost:3000/countries

🔍 Get a specific country
curl http://localhost:3000/countries/Nigeria

🗑️ Delete a country
curl -X DELETE http://localhost:3000/countries/Nigeria

📊 Check status
curl http://localhost:3000/status

🖼️ View summary image

Open your browser:

http://localhost:3000/countries/image

🧾 Example Responses
✅ Status
{
  "total_countries": 250,
  "last_refreshed_at": "2025-10-28T18:00:00Z"
}

✅ Country
{
  "id": 1,
  "name": "Nigeria",
  "capital": "Abuja",
  "region": "Africa",
  "population": 206139589,
  "currency_code": "NGN",
  "exchange_rate": 1600.23,
  "estimated_gdp": 25767448125.2,
  "flag_url": "https://flagcdn.com/ng.svg",
  "last_refreshed_at": "2025-10-28T18:00:00Z"
}

🧠 Database Schema
Column	Type	Description
id	integer (auto)	Primary key
name	string	Country name
capital	string	Capital city
region	string	Continent or region
population	bigint	Total population
currency_code	string	First currency code
exchange_rate	decimal	Exchange rate vs USD
estimated_gdp	decimal	Computed GDP estimate
flag_url	string	URL to country flag
last_refreshed_at	timestamp	Last refresh time
🧰 Common Issues & Fixes
Problem	Fix
Error: SQLITE_CANTOPEN	Run migrations again or ensure write permission in project folder
sharp install error	Try npm install sharp --ignore-scripts or switch to SVG image fallback
503 External data source unavailable	Check your internet or wait and re-run /countries/refresh
curl not recognized	Use Postman or browser (http://localhost:3000/status)