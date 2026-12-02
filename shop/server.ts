import express from "express";
import type { NextFunction, Request, Response } from "express";
import {
  ConflictError,
  NotFoundError,
  createCustomer,
  createPurchase,
  getCustomer,
  isSortKey,
  listCustomers,
} from "./repo.js";
import type { PurchaseItem, SortKey } from "./repo.js";
import { authRouter, requireLogin } from "./auth-routes.js";

const app = express();
app.use(express.json());

function field(source: unknown, key: string): unknown {
  return typeof source === "object" && source !== null
    ? (source as Record<string, unknown>)[key]
    : undefined;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function nonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function positiveInt(value: unknown): value is number {
  return nonNegativeInt(value) && value > 0;
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function optionalText(value: unknown): string | null {
  return nonEmpty(value) ? value.trim() : null;
}

function parseId(value: string | undefined): number | undefined {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function parseItems(value: unknown): PurchaseItem[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const items: PurchaseItem[] = [];
  for (const entry of value) {
    const productCode = field(entry, "productCode");
    const quantity = field(entry, "quantity");
    if (!nonEmpty(productCode) || !positiveInt(quantity)) {
      return undefined;
    }
    items.push({ productCode, quantity });
  }
  return items;
}

app.use(authRouter);
app.use("/customers", requireLogin);

app.get("/customers", async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const sortParam = typeof req.query.sort === "string" ? req.query.sort : "name";
  if (!isSortKey(sortParam)) {
    res.status(400).json({ error: "sort must be name, code, lastPurchase or balance" });
    return;
  }
  const sort: SortKey = sortParam;
  res.json(await listCustomers(search, sort));
});

app.post("/customers", async (req, res) => {
  const code = field(req.body, "code");
  const name = field(req.body, "name");
  if (!nonEmpty(code) || !nonEmpty(name)) {
    res.status(400).json({ error: "code and name are required" });
    return;
  }
  const customer = await createCustomer({
    code,
    name,
    hasShop: field(req.body, "hasShop") === true,
    phone: optionalText(field(req.body, "phone")),
    address: optionalText(field(req.body, "address")),
  });
  res.status(201).json(customer);
});

app.get("/customers/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) {
    res.status(400).json({ error: "valid id is required" });
    return;
  }
  res.json(await getCustomer(id));
});

app.post("/customers/:id/purchases", async (req, res) => {
  const id = parseId(req.params.id);
  const purchasedAt = field(req.body, "purchasedAt");
  const amount = field(req.body, "amount");
  const balance = field(req.body, "balance");
  const items = parseItems(field(req.body, "items"));
  if (
    id === undefined ||
    !isDate(purchasedAt) ||
    !nonNegativeInt(amount) ||
    !nonNegativeInt(balance) ||
    items === undefined
  ) {
    res.status(400).json({
      error: "valid id, purchasedAt (YYYY-MM-DD), amount, balance and a non-empty items list are required",
    });
    return;
  }
  const purchaseId = await createPurchase(id, { purchasedAt, amount, balance, items });
  res.status(201).json({ id: purchaseId });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof NotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.message });
    return;
  }
  console.log("Unexpected error:", error);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = 3001;
app.listen(PORT, "127.0.0.1", () => {
  console.log("Shop API running on http://localhost:" + PORT);
});