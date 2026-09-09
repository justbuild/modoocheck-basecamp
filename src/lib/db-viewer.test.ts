import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PAGE_SIZE, listTables, readTablePage } from "./db-viewer";

let db: Database.Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, owner_token_ciphertext TEXT NOT NULL);
    CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT, attachment BLOB);
    CREATE TABLE scoped_notes (id INTEGER PRIMARY KEY, owner_account TEXT NOT NULL, body TEXT);
    CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT, created_at NUMERIC);
  `);
  db.prepare("INSERT INTO sessions (id, owner_token_ciphertext) VALUES (?, ?)").run("s1", "secret");
  db.prepare("INSERT INTO scoped_notes (owner_account, body) VALUES (?, ?), (?, ?)")
    .run("owner-a", "a", "owner-b", "b");
});

afterEach(() => {
  db.close();
});

describe("listTables", () => {
  it("hides sessions and internal tables, and reports row counts", () => {
    db.prepare("INSERT INTO notes (body) VALUES (?)").run("hello");
    const tables = listTables(db);
    expect(tables.map((table) => table.name)).toEqual(["notes", "scoped_notes"]);
    expect(tables[0].rowCount).toBe(1);
  });
});

describe("readTablePage", () => {
  it("refuses hidden and unknown tables", () => {
    expect(readTablePage(db, "sessions", 1)).toBeNull();
    expect(readTablePage(db, "__drizzle_migrations", 1)).toBeNull();
    expect(readTablePage(db, "missing", 1)).toBeNull();
  });

  it("returns columns, formatted cells, and clamps the page", () => {
    db.prepare("INSERT INTO notes (body, attachment) VALUES (?, ?)").run(null, Buffer.from([1, 2, 3]));
    db.prepare("INSERT INTO notes (body) VALUES (?)").run("x".repeat(300));
    const page = readTablePage(db, "notes", 99);
    expect(page).not.toBeNull();
    expect(page!.page).toBe(1);
    expect(page!.pageCount).toBe(1);
    expect(page!.columns.map((column) => column.name)).toEqual(["id", "body", "attachment"]);
    expect(page!.columns[0].primaryKey).toBe(true);
    expect(page!.rows[0][1]).toBeNull();
    expect(page!.rows[0][2]).toBe("<BLOB 3 bytes>");
    expect(page!.rows[1][1]).toHaveLength(201);
    expect(page!.rows[1][1]!.endsWith("…")).toBe(true);
  });

  it("paginates with a fixed page size", () => {
    const insert = db.prepare("INSERT INTO notes (body) VALUES (?)");
    for (let index = 0; index < PAGE_SIZE + 5; index += 1) insert.run(`row-${index}`);
    const first = readTablePage(db, "notes", 1)!;
    const second = readTablePage(db, "notes", 2)!;
    expect(first.rows).toHaveLength(PAGE_SIZE);
    expect(second.rows).toHaveLength(5);
    expect(second.pageCount).toBe(2);
  });

  it("scope 컬럼이 있는 테이블은 계정으로 필터하고 없는 테이블은 전체를 보여준다", () => {
    const scope = { column: "owner_account", value: "owner-a" };
    const tables = listTables(db, scope);
    expect(tables.find((table) => table.name === "scoped_notes")?.rowCount).toBe(1);
    expect(tables.find((table) => table.name === "notes")?.rowCount).toBe(0);

    const scoped = readTablePage(db, "scoped_notes", 1, scope);
    expect(scoped?.rows).toHaveLength(1);
    expect(scoped?.rows[0][2]).toBe("a");

    db.prepare("INSERT INTO notes (body) VALUES (?), (?)").run("one", "two");
    const unscoped = readTablePage(db, "notes", 1, scope);
    expect(unscoped?.rows).toHaveLength(2);
    expect(unscoped?.rowCount).toBe(2);
  });
});
