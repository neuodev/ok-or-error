# Working agreements

## The package

- `ok-or-error` is a TypeScript package published to npm: `safe`, `createSafe` (a `safe` whose errors
  are a type of your own) and the types they return. Its
  public surface is what `src/index.ts` exports; anything else in `src/` is internal and may change.
- It runs in Node, Workers and browsers, so `src/` assumes no runtime's globals (`tsconfig.json`,
  `types: []`): a global it needs is declared where it is used (`setTimeout` in `src/time.ts`).
- A change to the public surface is a breaking change unless it only adds (see commits, below).

## Code style

- Write clean, readable, maintainable code. Document it so that someone new to the codebase can
  understand what it does and decide what to change. Include examples for every edge case and
  calculation.
- Document with JSDoc (`/** … */`), so an editor shows it on hover: every function, class, method,
  type, constant and field gets its comment as JSDoc directly above it, and a file's overview is a
  JSDoc block at its top.
- Document inside bodies the same way: each group of lines that computes or decides something gets
  a JSDoc block directly above it, saying what it is, with an example in real values for every
  calculation (`"1.5m" → 1.5 × 60,000 = 90,000`). A body too long to document this way is split into
  small named functions. `//` is only for a one-line aside (a tool directive, a pointer elsewhere).
  `src/retry.ts` shows the style.
- Tests mirror `src/` file for file: `src/safe.ts` is tested in `test/safe.test.ts`. Helpers shared
  by tests sit in `test/`, named for what they make (`test/flaky.ts`).
- 100% test coverage, whatever it costs: the run fails below 100% (`thresholds: { 100: true }`).
- Test the code as it is: writing tests never changes `src/`, neither a test-only setting nor a type
  reshaped for a test's sake. A branch the rules above leave out of reach is raised with the person
  asking, not worked around in the source.
- Never mock a local module: our own code always runs in tests. Any third-party module may be faked.
- Never write Arabic in code: sources, tests and comments are in English.
- Prefer declarative code to imperative code.
- Logic over arrays and objects is written declaratively with the built-ins (`map`, `filter`,
  `find`, `some`…): never a loop or `reduce`. Repeating until something holds is a recursive
  function (`makeAttempts` in `src/retry.ts`).
- No magic numbers. A number that means something (a threshold, a limit, a unit) is a named constant
  whose name or comment gives its unit: `if (gap > MAX_GAP_MONTHS)`, never `if (gap > 6)`. Plain
  arithmetic needs no name (`i + 1`, halving for a median).
- Enum values are lower kebab-case everywhere: TypeScript unions and string values
  (`full-time`, `in-progress`; never `full_time` or `InProgress`).
- File names are a single lower-case word; the folder carries the context. When one word can't say
  what the file is, nest it under folders that do. The only exceptions are names a tool fixes:
  `vitest.config.ts`.
- A function's name starts with a verb and says clearly what it does: `settleCall`, `computeWait`,
  `buildFailure`, `toMs`; never a bare noun (`retryInterval`, `msOf`) or a vague verb (`attempt`,
  `keep`). Predicates read as questions (`isThenable`, `isErr`). Two exceptions: `safe`, the
  package's name for itself, and `Result`'s methods, named as Rust's are, in camelCase (`err`,
  `unwrapOr`), so they read the same to anyone who knows Rust.
- Fields, parameters and options are named with one word when one says it; the type or object
  carries the context: an edit is `{ old, new, all: true }`, not `{ oldText, newText, replaceAll: true }`.
  When one word can't say it, nest the fields that share a word under it:
  `{ instructions: { md, html } }`, not `{ instructionsMd, instructionsHtml }`.
- A map (a `Record` or `Map`, field, parameter, variable or constant) is named for its value and its
  key, `<value>By<key>`, the value singular, ahead of the one-word rule above: `MS_BY_UNIT`; never
  `UNIT_MS`.

## Tools

- Author files with the Write and Edit tools, never Bash heredocs, `sed -i` or `echo >`. Bash is for
  running things: builds, tests, git, searches. Never `npx`: run a binary with `pnpm exec`.
- Verify a change with `pnpm typecheck`, `pnpm test` and `pnpm lint`; `pnpm build` when it touches
  what is published (`src/`, `tsconfig.json`, `package.json`).
- Run anything that takes a while (tests, typechecking, linting, builds) in the background, and keep
  working on the tasks left, or take the user's next message, while it runs. Never sit waiting on
  it; read its result once it finishes.

## Docs and tickets

- A doc (any Markdown file we write) never exceeds 250 lines, whatever it costs. When an addition
  would push it past, tighten or cut what is there, or split a topic into its own file next to it.
- Keep only what a reader needs to understand and decide: the rules, the reasons behind them, and an
  example for every calculation. No filler, no repetition, and nothing the code or git history
  already says.
- A ticket's description stays under 100 lines, whatever it costs. Keep it very concise and direct:
  the goal, and only what the person asking has decided. Anything they have not decided is a
  question to ask them, not a detail to fill in.
- Draft a ticket first as a Markdown file in a temp directory (`./tmp/tickets/<short-kebab-summary>.md`)
  and show it to the user. Revise that file with them until they approve it. Only then create it.

## TypeScript

- Import local modules through `@/` with no extension: `@/result`, not `./result.js`. Tests import
  their helpers through `@test/`: `@test/flaky`.
- A single-statement `if` goes on one line, without braces:
  `if (ms === null) throw new Error(\`Not a duration: "${duration}"\`);`
- A condition never does the work it tests. A call that changes something or is awaited goes into a
  `const` named for what it answers, and the `if` or ternary reads that name:
  `const applied = state.apply(signal, payload); if (!applied) log.info(…);`, never
  `if (!state.apply(signal, payload))`. A check that only reads a value (`isThenable(value)`,
  `result.isErr()`) may stay inline.
- No placeholder fallbacks (`?? ""`, `|| 0`) to paper over a missing value. Handle the missing case
  explicitly, or return `null` and let the caller decide.
- No ad-hoc `try`/`catch` outside `src/settle.ts`, the one place that turns throws into Results:
  everywhere else, `safe`. One call that already returns a promise is `safe(save(row))`, never
  `safe(() => save(row))`; a function is for a block of several statements, one handed in as a value,
  or trying again with a policy: `safe(() => save(row), policy)`.
- Never cast (`as T`). Narrow unknown data with a type guard that checks it (`isThenable`), and
  derive types from values (`(typeof UNITS)[number]`), not the other way round.
- Never read an array or tuple by position with brackets: no `items[0]`, `items[i]`, or `entry[1]`
  on an `Object.entries` pair, not even when the type says it is there. Use `.at(i)` and handle the
  `undefined` it can return, or destructure (`const [key, value] = entry`). Brackets are for
  records' keys only (`MS_BY_UNIT[unit]`).
- Minimise destructuring. Read an object's field where it is used (`policy.maximumAttempts`), never
  unpack it into locals first. Destructure only a tuple's items (above) and a function's object
  parameter.
- More than three parameters, or two or more with a boolean or number among them, become one object
  parameter: `computeWait({ policy, attempt })`.
- A ternary is only for a simple expression that fits on one line. Anything longer (nested,
  multi-line, an `await` inside) becomes a small function with early returns.

## Dependencies and commits

- No runtime dependencies: `dependencies` stays empty, so the package installs nothing else. What a
  dependency would do is written in `src/`; tooling (TypeScript, Vitest, Biome) is a dev dependency.
- Pin exact versions (`"vitest": "4.1.11"`, never `^` or `~`), so every upgrade is a deliberate
  manifest change. `savePrefix: ""` (`pnpm-workspace.yaml`) makes `pnpm add` do this; hand edits
  must too.
- Never mention the agent that co-authored a change: no `Co-Authored-By` trailer, no "Generated
  with …" line, in commits, pull requests, issues, comments or code.
- [Conventional Commits](https://www.conventionalcommits.org/): `<type>: <summary>`, e.g.
  `feat: retry with a backoff policy`. Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`,
  `build`, `ci`, `chore`.
- Summary in the imperative mood, lower case, no trailing period.
- Mark breaking changes with `!` after the type and a `BREAKING CHANGE:` footer.
- Commit in logical commits as the work goes, never one commit for everything: each holds one
  change with its tests, and passes typecheck, tests and lint on its own.
- Never commit to `main`. Before the first commit of a change, create a branch for it off `main`
  (`git switch -c feat/retry-jitter`), named `<type>/<short-kebab-summary>` after the change's commit
  type, and commit there.
- Never push; pushing is the user's call. Changes reach `main` only through a merged pull request.
- Build a larger feature in stages, laid out up front. Finish one stage, verify it (typecheck, tests,
  lint), and stop for the user's review. Commit it alone once they approve, then start the next, so
  a reviewer can follow the change commit by commit. Work from a later stage stays out of the
  current commit.
