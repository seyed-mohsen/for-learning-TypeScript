import { createUser } from "./auth.js";
import { pool } from "./db.js";

const [username, password] = process.argv.slice(2);

async function main(): Promise<void> {
  if (username === undefined || password === undefined) {
    throw new Error("Usage: create-admin <username> <password>");
  }
  const user = await createUser(username, password, "ADMIN");
  console.log("Created admin:", user.username);
}

main()
  .catch((error) => {
    console.log("Error:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());