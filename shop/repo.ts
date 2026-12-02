import { pool } from "./db.js";
import { normalizeDigits } from "./text.js";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

export interface Customer {
  id: number;
  code: string;
  name: string;
  hasShop: boolean;
  phone: string | null;
  address: string | null;
}

export interface CustomerSummary extends Customer {
  lastPurchaseAt: string | null;
  lastAmount: number | null;
  balance: number | null;
}

export interface PurchaseItem {
  productCode: string;
  quantity: number;
}

export interface Purchase {
  id: number;
  purchasedAt: string;
  amount: number;
  balance: number;
  items: PurchaseItem[];
}

export interface NewCustomer {
  code: string;
  name: string;
  hasShop: boolean;
  phone: string | null;
  address: string | null;
}

export interface NewPurchase {
  purchasedAt: string;
  amount: number;
  balance: number;
  items: PurchaseItem[];
}

const ORDER_BY = {
  name: "c.name",
  code: "c.code",
  lastPurchase: "lp.purchased_at DESC NULLS LAST",
  balance: "lp.balance DESC NULLS LAST",
} as const;

export type SortKey = keyof typeof ORDER_BY;

export function isSortKey(value: string): value is SortKey {
  return (Object.keys(ORDER_BY) as string[]).includes(value);
}

function pgCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

export async function listCustomers(
  search: string | undefined,
  sort: SortKey
): Promise<CustomerSummary[]> {
  const term = search?.trim() ?? "";
  const pattern = term === "" ? null : "%" + normalizeDigits(term) + "%";
  const result = await pool.query<CustomerSummary>(
    `SELECT c.id, c.code, c.name, c.has_shop AS "hasShop", c.phone, c.address,
            to_char(lp.purchased_at, 'YYYY-MM-DD') AS "lastPurchaseAt",
            lp.amount AS "lastAmount", lp.balance AS "balance"
     FROM customers c
     LEFT JOIN (
       SELECT DISTINCT ON (customer_id) customer_id, purchased_at, amount, balance
       FROM purchases
       ORDER BY customer_id, purchased_at DESC, id DESC
     ) lp ON lp.customer_id = c.id
     WHERE ($1::text IS NULL OR c.name ILIKE $1 OR c.code ILIKE $1 OR c.phone ILIKE $1)
     ORDER BY ${ORDER_BY[sort]}, c.id`,
    [pattern]
  );
  return result.rows;
}

export async function createCustomer(input: NewCustomer): Promise<Customer> {
  try {
    const result = await pool.query<Customer>(
      `INSERT INTO customers (code, name, has_shop, phone, address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, has_shop AS "hasShop", phone, address`,
      [
        input.code.trim(),
        input.name.trim(),
        input.hasShop,
        input.phone === null ? null : normalizeDigits(input.phone.trim()),
        input.address,
      ]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error("Insert failed");
    }
    return row;
  } catch (error) {
    if (pgCode(error) === "23505") {
      throw new ConflictError("Customer code already exists");
    }
    throw error;
  }
}

export async function getCustomer(
  id: number
): Promise<Customer & { purchases: Purchase[] }> {
  const found = await pool.query<Customer>(
    `SELECT id, code, name, has_shop AS "hasShop", phone, address
     FROM customers WHERE id = $1`,
    [id]
  );
  const customer = found.rows[0];
  if (customer === undefined) {
    throw new NotFoundError("Customer not found: " + id);
  }
  const purchases = await pool.query<Purchase>(
    `SELECT p.id, to_char(p.purchased_at, 'YYYY-MM-DD') AS "purchasedAt",
            p.amount, p.balance,
            COALESCE(
              json_agg(json_build_object('productCode', i.product_code, 'quantity', i.quantity)
                       ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL),
              '[]'
            ) AS items
     FROM purchases p
     LEFT JOIN purchase_items i ON i.purchase_id = p.id
     WHERE p.customer_id = $1
     GROUP BY p.id
     ORDER BY p.purchased_at DESC, p.id DESC`,
    [id]
  );
  return { ...customer, purchases: purchases.rows };
}

export async function createPurchase(
  customerId: number,
  input: NewPurchase
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ id: number }>(
      `INSERT INTO purchases (customer_id, purchased_at, amount, balance)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [customerId, input.purchasedAt, input.amount, input.balance]
    );
    const purchase = result.rows[0];
    if (purchase === undefined) {
      throw new Error("Insert failed");
    }
    for (const item of input.items) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_code, quantity)
         VALUES ($1, $2, $3)`,
        [purchase.id, item.productCode.trim(), item.quantity]
      );
    }
    await client.query("COMMIT");
    return purchase.id;
  } catch (error) {
    await client.query("ROLLBACK");
    if (pgCode(error) === "23503") {
      throw new NotFoundError("Customer not found: " + customerId);
    }
    throw error;
  } finally {
    client.release();
  }
}