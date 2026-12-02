import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

describe("password hashing", () => {
  it("accepts the right password", async () => {
    const hash = await hashPassword("secret-123");
    expect(await verifyPassword("secret-123", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("secret-123");
    expect(await verifyPassword("secret-124", hash)).toBe(false);
  });

  it("makes different hashes for the same password", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("rejects a broken stored value", async () => {
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});