CREATE TABLE customers (
    id SERIAL PRIMARY KEY , 
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL , 
    has_shop BOOLEAN NOT NULL DEFAULT false , 
    phone TEXT , 
    address TEXT 
);

CREATE TABLE purchases (
    id SERIAL PRIMARY KEY,
    customers_id INTEGER NOT NULL REFERENCES customers(id),
    purchases_at DATE NOT NULL ,
    amount INTEGER NOT NULL CHECK (amount >= 0),
    balance INTEGER NOT NULL CHECK (balance >= 0 )
);