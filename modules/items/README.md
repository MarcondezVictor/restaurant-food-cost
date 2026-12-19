# Items: ingredients and packages

Owner: repository owner. Route: none yet (the setup wizard is R9). Registry id: none yet.

## 0. Today

Two tables with their rules in the database (R7), and the conversion and cost rules as pure functions (R8). No screen, and nothing calls the functions yet.

## 1. Goal

The owner and the admin register each ingredient once, the way it arrives, is counted and goes into a recipe. Every later number (invoice, recipe, count) uses it.

## 2. Who uses it and what they do

| Role              | Actions                                |
| ----------------- | -------------------------------------- |
| `owner`, `admin`  | Read, create, change, archive, restore |
| `manager`, `chef` | Read                                   |
| Anyone outside    | Nothing                                |

## 3. Main path

Comes with the setup wizard (R9).

## 4. Data

Why the model is like this: ADR 0002 and ADR 0012. Columns and limits: `supabase/migrations/20261219000000_r7_items.sql`.

- `items`: what is bought or prepared, its base unit, the size of one unit, loss, and the package used for counting.
- `item_packages`: packages of an item, nested. The size in base units is computed (R8), never stored here.

Rules that later code must know:

- **Unknown is empty and `missing`.** "No loss" is 0, not empty. The size of one unit exists only for items in `un`; inserting one needs `unit_size_status` (`missing` when nobody knows).
- **The base unit is locked by the first package**, even an archived one. Tables that store quantities without a package (purchases, counts, recipes) must add their own lock.
- **One active name** per company, and per item for packages, ignoring capital letters and spaces at the ends. Restoring fails while the name is taken.
- **Archived is not broken.** An archived package still counts where it is already used; it is only not offered for new use.

### Saving at the same time

A new package, a change of what is inside a package, and a change of the base unit all take the same lock per item before they look. If the package is saved first, the change of the base unit is refused. If the base unit changes first, the package is saved under the new unit, so the action that creates a package (R9) must check that the base unit is still the one the person saw.

### Cost rules

`rules.ts` holds the calculations and `fraction.ts` the exact arithmetic. Every rule has an example in `docs/unit-cases.md`.

- **Nothing is rounded on the way.** Values are exact fractions; `toDecimal()` rounds to show (2) or to store (6).
- **A result has a value and a status, or no value and `missing`.** Impossible values (loss of 100%, yield of 0) count as unknown.
- **A purchase is its net line total and its quantity in base units**, not a price per package. The purchase lines (R13) should store both.
- **A loop throws `CycleError`** with the ids in it, in recipes and in packages. An action that saves a recipe must catch it and say where the loop is.
- **The average uses the purchases it receives.** Which period, and the stock at its start, are decided in R24.

## 5. In and out of this stage

In: tables, access, seed, cost rules.
Out: prices and suppliers (E2), screens (R9), preparation recipes (R19).

## 6. Stories

- [x] Task: migration, RLS, seed, pgTAP (R7).
- [x] Task: conversion and cost rules, unit tests (R8).
