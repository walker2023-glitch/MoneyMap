import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach } from "vitest";
import { resetDatabaseConnection } from "../persistence/db";

beforeEach(async () => {
  await resetDatabaseConnection();
  globalThis.indexedDB = new IDBFactory();
});
