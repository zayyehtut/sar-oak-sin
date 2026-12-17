/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-import-legacy",
      comment: "Active code, tests, scripts, and infra must never import from legacy/.",
      severity: "error",
      from: {
        path: "^(src|tests|scripts|infra)/",
      },
      to: {
        path: "^legacy/",
      },
    },
    {
      name: "no-components-runtime-db-or-server",
      comment: "UI components must not runtime-import src/db/, src/mcp/, or server-only modules.",
      severity: "error",
      from: {
        path: "^src/components/",
      },
      to: {
        path: "^(src/db/|src/mcp/|src/lib/api/|src/lib/auth/(server|access|mcp-verifier)\\.ts$|src/lib/services/|src/lib/storage/|src/lib/skill/|src/lib/epub/|src/lib/pdf/|src/lib/markdown\\.ts$|src/lib/config\\.ts$)",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "no-components-type-import-db-or-server",
      comment: "Flag type-only imports from UI components into db/services/storage until shared DTO types are extracted.",
      severity: "warn",
      from: {
        path: "^src/components/",
      },
      to: {
        path: "^(src/db/|src/lib/services/|src/lib/storage/)",
        dependencyTypes: ["type-only"],
      },
    },
    {
      name: "mcp-must-use-services-not-db",
      comment: "src/mcp/ must route through src/lib/services/ instead of importing src/db/ directly.",
      severity: "error",
      from: {
        path: "^src/mcp/",
      },
      to: {
        path: "^src/db/",
      },
    },
    {
      name: "no-client-lib-import-server",
      comment: "Client-side src/lib/ helpers must not runtime-import src/db/, src/mcp/, or server-only modules.",
      severity: "error",
      from: {
        path: "^src/lib/(auth/client|clipboard|i18n|offline-idb|reader-highlight|reader-prefs)\\.ts$",
      },
      to: {
        path: "^(src/db/|src/mcp/|src/lib/api/|src/lib/auth/(server|access|mcp-verifier)\\.ts$|src/lib/services/|src/lib/storage/|src/lib/skill/|src/lib/epub/|src/lib/pdf/|src/lib/markdown\\.ts$|src/lib/config\\.ts$)",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "no-circular-src",
      comment: "Avoid circular dependencies inside src/.",
      severity: "error",
      from: {
        path: "^src/",
      },
      to: {
        circular: true,
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    exclude: {
      path: "^(legacy|\\.next|out|drizzle|public|skill|\\.agents|\\.scratch)/",
    },
    tsPreCompilationDeps: "specify",
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["types", "typings", "module", "main"],
    },
  },
};
