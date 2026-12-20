import { describe, expect, test } from 'vitest';
import { drizzle as pgDrizzle } from '~/node-postgres';
import { integer, pgTable, text } from '~/pg-core';
import { eq, sql } from '~/sql';

const pgDb = pgDrizzle.mock();

const user = pgTable('user', {
	id: integer().primaryKey(),
	display_name: text(),
	email: text(),
});

const params: { name?: string; email?: string } = { name: 'New name', email: 'a@b.c' };

describe('unknown column keys in write operations', () => {
	test('update set rejects spread object with stale key', () => {
		expect(() => pgDb.update(user).set({ ...params })).toThrowError(
			'Column "name" does not exist in table "user"',
		);
	});

	test('update set rejects direct params object with stale key', () => {
		expect(() => pgDb.update(user).set(params)).toThrowError(
			'Column "name" does not exist in table "user"',
		);
	});

	test('all-stale update set throws unknown column instead of emitting invalid set SQL', () => {
		expect(() => pgDb.update(user).set({ name: 'New name' } as any).where(eq(user.id, 1)).toSQL()).toThrowError(
			'Column "name" does not exist in table "user"',
		);
	});

	test('update set rejects inherited property names', () => {
		expect(() => pgDb.update(user).set({ toString: 'value' } as any)).toThrowError(
			'Column "toString" does not exist in table "user"',
		);
	});

	test('insert values rejects object with stale key', () => {
		expect(() => pgDb.insert(user).values({ id: 1, ...params })).toThrowError(
			'Column "name" does not exist in table "user"',
		);
	});

	test('insert values rejects stale key in any row', () => {
		expect(() => pgDb.insert(user).values([{ id: 1, email: 'a@b.c' }, { id: 2, name: 'New name' } as any]))
			.toThrowError('Column "name" does not exist in table "user"');
	});

	test('on conflict update set reuses stale key validation', () => {
		expect(() =>
			pgDb.insert(user).values({ id: 1 }).onConflictDoUpdate({
				target: user.id,
				set: { ...params },
			})
		).toThrowError('Column "name" does not exist in table "user"');
	});

	test('valid update set with SQL expression and column mapping still works', () => {
		const query = pgDb.update(user).set({
			display_name: sql`upper(${user.email})`,
			email: user.email,
		}).where(eq(user.id, 1)).toSQL();

		expect(query.sql).toBe(
			'update "user" set "display_name" = upper("user"."email"), "email" = "user"."email" where "user"."id" = $1',
		);
		expect(query.params).toStrictEqual([1]);
	});

	test('valid update set ignores undefined values for known columns', () => {
		const query = pgDb.update(user).set({ display_name: 'New name', email: undefined }).where(eq(user.id, 1))
			.toSQL();

		expect(query.sql).toBe('update "user" set "display_name" = $1 where "user"."id" = $2');
		expect(query.params).toStrictEqual(['New name', 1]);
	});

	test('empty valid update set still throws no values to set', () => {
		expect(() => pgDb.update(user).set({ display_name: undefined })).toThrowError('No values to set');
	});

	test('valid insert values with SQL expression still works', () => {
		const query = pgDb.insert(user).values({
			id: 1,
			display_name: sql`upper(${sql.param('name')})`,
			email: 'a@b.c',
		}).toSQL();

		expect(query.sql).toBe('insert into "user" ("id", "display_name", "email") values ($1, upper($2), $3)');
		expect(query.params).toStrictEqual([1, 'name', 'a@b.c']);
	});
});
