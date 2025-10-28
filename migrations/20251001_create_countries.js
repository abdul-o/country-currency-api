// migrations/20251001_create_countries.js
exports.up = function(knex) {
  return knex.schema.createTable('countries', table => {
    table.increments('id').primary();
    table.string('name').notNullable().unique();
    table.string('capital');
    table.string('region');
    table.bigInteger('population').notNullable();
    table.string('currency_code');
    table.decimal('exchange_rate', 18, 6);
    table.decimal('estimated_gdp', 30, 6);
    table.string('flag_url');
    table.timestamp('last_refreshed_at').defaultTo(knex.fn.now());
  });
};

exports.down = function(knex) {
  return knex.schema.dropTableIfExists('countries');
};
