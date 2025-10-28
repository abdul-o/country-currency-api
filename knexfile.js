// knexfile.js
require('dotenv').config();

module.exports = {
  development: {
    client: process.env.DB_CLIENT || 'sqlite3',
    connection: process.env.DB_CLIENT === 'mysql'
      ? {
          host: process.env.DB_HOST || '127.0.0.1',
          user: process.env.DB_USER || 'root',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'countries_db'
        }
      : {
          filename: './dev.sqlite3'
        },
    useNullAsDefault: true,
    migrations: {
      directory: './migrations'
    }
  }
};
