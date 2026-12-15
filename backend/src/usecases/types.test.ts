import { describe, expect, it } from "vitest";
import { MemoryItemTable } from "../../test/fakes/memoryItemTable.ts";
import { SequenceIds, SteppedClock } from "../../test/helpers/fakes.ts";
import { TableDefinitionRepository } from "../adapters/table/repositories/TableDefinitionRepository.ts";
import { bootstrapDefinitions } from "./admin/bootstrap.ts";
import type { Definition } from "@intake/shared/definitions/types";
import type { DefinitionProvider } from "@intake/shared/ports/definitions";
import type { CatalogEntry } from "@intake/shared/ports/models";
import { listTypes } from "./types.ts";

const ctx = { oid: "o", email: "a@example.test", name: "A", roles: [] };

describe("listTypes", () => {
  it("lists the nine types in order; Innovation and the eight domain types have a published version and can be started", async () => {
    const defs = new TableDefinitionRepository(
      new MemoryItemTable(),
      new SteppedClock(),
      new SequenceIds("T"),
    );
    expect(await listTypes({ definitions: defs }, ctx)).toEqual({ items: [] });
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const { items } = await listTypes({ definitions: defs }, ctx);
    expect(items.map((t) => [t.id, t.startable, t.publishedVersion])).toEqual([
      ["innovation", true, 1],
      ["security", true, 1],
      ["compliance", true, 1],
      ["legal", true, 1],
      ["architecture", true, 1],
      ["edw", true, 1],
      ["applications", true, 1],
      ["ai", true, 1],
      ["projectManagement", true, 1],
    ]);
    expect(items[0]).toMatchObject({
      label: "Innovation",
      referencePrefix: "INN",
    });
  });

  it("aiDraft is true for Innovation and false for the domain types (no prefill task)", async () => {
    const defs = new TableDefinitionRepository(
      new MemoryItemTable(),
      new SteppedClock(),
      new SequenceIds("T"),
    );
    await bootstrapDefinitions({ definitions: defs, store: defs });
    const { items } = await listTypes({ definitions: defs }, ctx);
    expect(items.map((t) => [t.id, t.aiDraft])).toEqual([
      ["innovation", true],
      ...items.slice(1).map((t) => [t.id, false]),
    ]);
  });

  describe("aiDraft needs a prefill task AND basics.ideaNarrative", () => {
    const entry = (id: string, order: number): CatalogEntry =>
      ({
        id,
        label: id,
        description: "",
        referencePrefix: id.slice(0, 3).toUpperCase(),
        order,
        publishedVersion: 1,
      }) as CatalogEntry;
    const stub = async (base: Definition): Promise<DefinitionProvider> => {
      const variants: Record<string, Definition> = {
        full: base,
        noTask: {
          ...base,
          aiTasks: base.aiTasks.filter((t) => t.kind !== "prefill"),
        },
        noQuestion: {
          ...base,
          questions: base.questions.filter(
            (q) => q.id !== "basics.ideaNarrative",
          ),
        },
      };
      return {
        listCatalog: async () =>
          Object.keys(variants).map((id, i) => entry(id, i + 1)),
        getCatalogEntry: async () => null,
        getPublished: async (id: string) => variants[id] ?? null,
        listVersions: async () => [1],
      };
    };
    it("is false when the prefill task is missing, and false when the question is missing", async () => {
      const real = new TableDefinitionRepository(
        new MemoryItemTable(),
        new SteppedClock(),
        new SequenceIds("T"),
      );
      await bootstrapDefinitions({ definitions: real, store: real });
      const base = (await real.getPublished("innovation"))!;
      expect(base.aiTasks.some((t) => t.kind === "prefill")).toBe(true);
      const { items } = await listTypes({ definitions: await stub(base) }, ctx);
      expect(items.map((t) => [t.id, t.aiDraft])).toEqual([
        ["full", true],
        ["noTask", false],
        ["noQuestion", false],
      ]);
    });
  });
});
