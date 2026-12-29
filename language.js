// Yantra: a small language. Text becomes tokens, tokens become instructions, and a machine runs them.
// Developed by Anuz Yadav, https://www.instagram.com/anuzz_yadu

export class YantraError extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}

const WORDS = new Set(["let", "fn", "if", "else", "while", "return", "true", "false", "nil", "and", "or", "break", "continue"]);
const SIGNS = ["==", "!=", "<=", ">=", "+", "-", "*", "/", "%", "<", ">", "=", "!", "(", ")", "{", "}", "[", "]", ",", ";"];
const ESCAPES = { n: "\n", t: "\t", '"': '"', "\\": "\\" };

/* Step 1: text to tokens */

export function tokens(text) {
  const out = [];
  let [at, line, fresh] = [0, 1, true];
  const add = (kind, value) => {
    out.push({ kind, value, line, fresh });
    fresh = false;
  };
  while (at < text.length) {
    const rest = text.slice(at, at + 400);
    const gap = /^[ \t\r]+|^#[^\n]*/.exec(rest);
    if (gap) at += gap[0].length;
    else if (text[at] === "\n") {
      [line, fresh] = [line + 1, true];
      at++;
    } else if (text[at] === '"') {
      let value = "";
      for (at++; text[at] !== '"'; at++) {
        if (at >= text.length || text[at] === "\n") throw new YantraError("This text has no closing quote.", line);
        if (text[at] !== "\\") value += text[at];
        else if (ESCAPES[text[++at]] === undefined) throw new YantraError(`"\\${text[at] ?? ""}" is not a known escape.`, line);
        else value += ESCAPES[text[at]];
      }
      at++;
      add("text", value);
    } else {
      const number = /^\d+(\.\d+)?/.exec(rest);
      const word = /^[\p{L}_][\p{L}\p{M}\p{N}_]*/u.exec(rest);
      const sign = SIGNS.find((s) => rest.startsWith(s));
      if (number) add("number", Number(number[0]));
      else if (word) add(WORDS.has(word[0]) ? word[0] : "name", word[0]);
      else if (sign) add(sign, sign);
      else throw new YantraError(`"${String.fromCodePoint(text.codePointAt(at))}" does not belong here.`, line);
      at += (number ?? word ?? [sign])[0].length;
    }
  }
  add("end", "the end of the program");
  return out;
}

/* Step 2: tokens to instructions, in one pass, with precedence climbing for sums */

const LEVELS = { or: 1, and: 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const OPS = { "==": "EQUAL", "!=": "DIFFER", "<": "LESS", ">": "MORE", "<=": "AT_MOST", ">=": "AT_LEAST", "+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV", "%": "REST" };

export const BUILTINS = {
  print: [-1, (args, vm) => (vm.out.push(args.map((v) => show(v)).join(" ")), null)],
  len: [1, ([v]) => (typeof v === "string" ? [...v].length : Array.isArray(v) ? v.length : fail(`len() does not work on ${type(v)}.`))],
  push: [2, ([list, v]) => (Array.isArray(list) ? (list.push(v), list) : fail(`push() needs a list, not ${type(list)}.`))],
  pop: [1, ([list]) => (!Array.isArray(list) ? fail(`pop() needs a list, not ${type(list)}.`) : list.length ? list.pop() : fail("The list is empty."))],
  text: [1, ([v]) => show(v)],
  floor: [1, ([v]) => (typeof v === "number" ? Math.floor(v) : fail(`floor() needs a number, not ${type(v)}.`))],
};

export function compile(source) {
  const list = tokens(source);
  let at = 0;
  let deep = 0; // inside brackets, new lines do not end a sum
  const functions = [];
  let fn = begin("main", []);

  function begin(name, params) {
    const made = { name, params, code: [], scopes: [params.map((p, slot) => ({ name: p, slot }))], size: params.length, slots: params.length, loops: [] };
    functions.push(made);
    return made;
  }
  const peek = () => list[at];
  const next = () => list[at++];
  const is = (kind) => peek().kind === kind;
  const take = (kind) => (is(kind) ? next() : null);
  const need = (kind, what = `"${kind}"`) => take(kind) ?? wrong(`Expected ${what}, but found ${peek().kind === "end" ? peek().value : `"${peek().value}"`}.`);
  const wrong = (message, line = peek().line) => {
    throw new YantraError(message, line);
  };
  const emit = (op, arg, line = list[Math.max(0, at - 1)].line) => fn.code.push({ op, arg, line }) - 1;
  const land = (index) => (fn.code[index].arg = fn.code.length);

  function find(name) {
    for (let i = fn.scopes.length - 1; i >= 0; i--) {
      const found = fn.scopes[i].findLast((v) => v.name === name);
      if (found) return found.slot;
    }
    return null;
  }
  function declare({ value, line }) {
    const scope = fn.scopes.at(-1);
    if (scope.some((v) => v.name === value)) wrong(`"${value}" already exists here.`, line);
    scope.push({ name: value, slot: fn.size++ });
    fn.slots = Math.max(fn.slots, fn.size);
    return fn.size - 1;
  }

  function block() {
    need("{");
    const [size, was] = [fn.size, deep];
    deep = 0;
    fn.scopes.push([]);
    while (!is("}")) {
      if (is("end")) wrong('A "}" is missing.');
      statement();
    }
    next();
    fn.scopes.pop();
    [fn.size, deep] = [size, was];
  }

  function statement() {
    const start = peek();
    if (take(";")) return;
    if (take("let")) {
      const name = need("name", "a name");
      need("=");
      expression();
      emit("STORE", declare(name), name.line);
    } else if (take("if")) {
      expression();
      const no = emit("JUMP_IF_NOT");
      block();
      if (take("else")) {
        const end = emit("JUMP");
        land(no);
        if (is("if")) statement();
        else block();
        land(end);
      } else land(no);
    } else if (take("while")) {
      const top = fn.code.length;
      expression();
      const out = emit("JUMP_IF_NOT");
      const loop = { top, breaks: [out] };
      fn.loops.push(loop);
      block();
      emit("JUMP", top);
      fn.loops.pop();
      loop.breaks.forEach(land);
    } else if (is("break") || is("continue")) {
      const loop = fn.loops.at(-1) ?? wrong(`"${start.value}" only works inside a loop.`);
      if (next().kind === "break") loop.breaks.push(emit("JUMP"));
      else emit("JUMP", loop.top);
    } else if (take("return")) {
      if (fn === functions[0]) wrong('"return" only works inside a function.', start.line);
      if (is("}") || is(";") || peek().fresh) emit("PUSH", null);
      else expression();
      emit("RETURN", undefined, start.line);
    } else if (is("fn") && list[at + 1].kind === "name") {
      next();
      const name = next();
      if (fn.scopes.length > 1 || fn !== functions[0]) wrong("Functions are made at the top level.", name.line);
      body(name.value, name.line);
    } else {
      expression();
      if (is("=")) {
        const last = fn.code.pop();
        next();
        if (last.op === "LOAD") {
          expression();
          emit("STORE", last.arg, start.line);
        } else if (last.op === "INDEX") {
          expression();
          emit("SET_INDEX", undefined, start.line);
        } else wrong("Only a name or a place in a list can get a value.", start.line);
      } else emit("DROP");
    }
    if (!is("}") && !is("end") && !take(";") && !peek().fresh) wrong(`Start a new line before "${peek().value}".`);
  }

  function body(name, line) {
    need("(");
    const params = [];
    while (!is(")")) {
      const param = need("name", "a name").value;
      if (params.includes(param)) wrong(`"${param}" is used twice.`);
      params.push(param);
      if (!take(",")) break;
    }
    need(")");
    if (functions.some((f) => f.name === name) || BUILTINS[name]) wrong(`There is already a function called "${name}".`, line);
    const outer = fn;
    fn = begin(name, params);
    block();
    emit("PUSH", null);
    emit("RETURN");
    fn = outer;
  }

  function expression(level = 0) {
    unary();
    for (;;) {
      const sign = peek();
      const power = LEVELS[sign.kind];
      if (!power || power <= level || (sign.fresh && !deep)) return;
      next();
      if (sign.kind === "and" || sign.kind === "or") {
        const skip = emit(sign.kind === "and" ? "SKIP_IF_NOT" : "SKIP_IF");
        expression(power);
        land(skip);
      } else {
        expression(power);
        emit(OPS[sign.kind], undefined, sign.line);
      }
    }
  }

  function unary() {
    const sign = take("-") ?? take("!");
    if (!sign) return calls();
    unary();
    emit(sign.kind === "-" ? "NEGATE" : "NOT", undefined, sign.line);
  }

  function several(end) {
    deep++;
    let count = 0;
    while (!is(end)) {
      expression();
      count++;
      if (!take(",")) break;
    }
    need(end);
    deep--;
    return count;
  }

  function calls() {
    value();
    while (!peek().fresh && (is("(") || is("["))) {
      const { line } = peek();
      if (next().kind === "(") emit("CALL", several(")"), line);
      else {
        deep++;
        expression();
        need("]");
        deep--;
        emit("INDEX", undefined, line);
      }
    }
  }

  function value() {
    const token = next();
    if (token.kind === "number" || token.kind === "text") emit("PUSH", token.value);
    else if (token.kind === "true" || token.kind === "false") emit("PUSH", token.kind === "true");
    else if (token.kind === "nil") emit("PUSH", null);
    else if (token.kind === "[") emit("LIST", several("]"));
    else if (token.kind === "(") {
      deep++;
      expression();
      need(")");
      deep--;
    } else if (token.kind === "name") {
      const slot = find(token.value);
      if (slot === null) emit("FUNCTION", token.value);
      else emit("LOAD", slot);
    } else {
      at--;
      wrong(`Expected a value, but found ${token.kind === "end" ? token.value : `"${token.value}"`}.`);
    }
  }

  while (!is("end")) statement();
  emit("STOP");
  // Functions may be used above the line where they are made, so names are checked at the end.
  for (const { code } of functions) {
    for (const step of code) {
      if (step.op !== "FUNCTION" || BUILTINS[step.arg]) continue;
      const index = functions.findIndex((f, i) => i && f.name === step.arg);
      if (index < 0) throw new YantraError(`Nothing here is called "${step.arg}".`, step.line);
    }
  }
  return functions.map(({ name, params, code, slots }) => ({ name, params, code, slots }));
}

/* Step 3: the machine */

class Func {
  constructor(name) {
    this.name = name;
  }
}
const fail = (message) => {
  throw new YantraError(message);
};
export const type = (v) => (v === null ? "nil" : Array.isArray(v) ? "a list" : v instanceof Func ? "a function" : { number: "a number", string: "text", boolean: "true or false" }[typeof v]);
export function show(v, inside = false, seen = []) {
  if (v === null) return "nil";
  if (typeof v === "string") return inside ? JSON.stringify(v) : v;
  if (v instanceof Func) return `fn ${v.name}`;
  if (!Array.isArray(v)) return String(v);
  return seen.includes(v) ? "[...]" : `[${v.map((item) => show(item, true, [...seen, v])).join(", ")}]`;
}
const truthy = (v) => v !== false && v !== null;
const number = (a, b, sign) => (typeof a === "number" && typeof b === "number" ? true : fail(`"${sign}" needs two numbers, not ${type(a)} and ${type(b)}.`));
const divide = (a, b) => (b === 0 ? fail("Cannot divide by zero.") : a / b);
const MATHS = {
  SUB: ["-", (a, b) => a - b], MUL: ["*", (a, b) => a * b], DIV: ["/", divide], REST: ["%", (a, b) => (b === 0 ? fail("Cannot divide by zero.") : a - b * Math.floor(a / b))],
  LESS: ["<", (a, b) => a < b], MORE: [">", (a, b) => a > b], AT_MOST: ["<=", (a, b) => a <= b], AT_LEAST: [">=", (a, b) => a >= b],
};

export class Machine {
  constructor(program, { depth = 200 } = {}) {
    this.program = program;
    this.depth = depth;
    this.out = [];
    this.stack = [];
    this.frames = [];
    this.steps = 0;
    this.done = false;
    this.enter(program[0], []);
  }

  enter(fn, args) {
    if (this.frames.length >= this.depth) fail("Too many calls inside each other. Is there a way out of the function?");
    this.frames.push({ fn, at: 0, slots: [...args, ...Array(fn.slots - args.length).fill(null)], base: this.stack.length });
  }

  get frame() {
    return this.frames.at(-1);
  }

  /** The instruction that runs next. */
  get upcoming() {
    return this.done ? null : this.frame.fn.code[this.frame.at];
  }

  step() {
    if (this.done) return false;
    const { stack, frame } = this;
    const { op, arg, line } = frame.fn.code[frame.at++];
    this.steps++;
    try {
      this.run(op, arg, stack, frame);
    } catch (problem) {
      this.done = true;
      if (problem instanceof YantraError) problem.line ??= line;
      throw problem;
    }
    return !this.done;
  }

  run(op, arg, stack, frame) {
    if (MATHS[op]) {
      const [b, a] = [stack.pop(), stack.pop()];
      const [sign, work] = MATHS[op];
      number(a, b, sign);
      stack.push(work(a, b));
      return;
    }
    switch (op) {
      case "PUSH": stack.push(arg); break;
      case "DROP": stack.pop(); break;
      case "LOAD": stack.push(frame.slots[arg]); break;
      case "STORE": frame.slots[arg] = stack.pop(); break;
      case "FUNCTION": stack.push(new Func(arg)); break;
      case "ADD": {
        const [b, a] = [stack.pop(), stack.pop()];
        if (typeof a === "string" || typeof b === "string") stack.push(show(a) + show(b));
        else stack.push(number(a, b, "+") && a + b);
        break;
      }
      case "EQUAL": case "DIFFER": {
        const [b, a] = [stack.pop(), stack.pop()];
        const same = a === b || (a instanceof Func && b instanceof Func && a.name === b.name);
        stack.push(same === (op === "EQUAL"));
        break;
      }
      case "NEGATE": {
        const v = stack.pop();
        stack.push(typeof v === "number" ? -v : fail(`"-" needs a number, not ${type(v)}.`));
        break;
      }
      case "NOT": stack.push(!truthy(stack.pop())); break;
      case "JUMP": frame.at = arg; break;
      case "JUMP_IF_NOT": if (!truthy(stack.pop())) frame.at = arg; break;
      case "SKIP_IF": case "SKIP_IF_NOT":
        if (truthy(stack.at(-1)) === (op === "SKIP_IF")) frame.at = arg;
        else stack.pop();
        break;
      case "LIST": stack.push(stack.splice(stack.length - arg, arg)); break;
      case "INDEX": {
        const [i, list] = [stack.pop(), stack.pop()];
        const items = typeof list === "string" ? [...list] : list;
        stack.push(items[this.place(items, i)]);
        break;
      }
      case "SET_INDEX": {
        const [v, i, list] = [stack.pop(), stack.pop(), stack.pop()];
        if (typeof list === "string") fail("Text cannot be changed. Make a new one.");
        list[this.place(list, i)] = v;
        break;
      }
      case "CALL": {
        const args = stack.splice(stack.length - arg, arg);
        const target = stack.pop();
        if (!(target instanceof Func)) fail(`This is ${type(target)}, so it cannot be called.`);
        const builtin = BUILTINS[target.name];
        const fn = builtin ? null : this.program.find((f, i) => i && f.name === target.name);
        const wanted = builtin ? builtin[0] : fn.params.length;
        if (wanted >= 0 && wanted !== arg) fail(`${target.name}() needs ${wanted} ${wanted === 1 ? "value" : "values"}, not ${arg}.`);
        if (builtin) stack.push(builtin[1](args, this));
        else this.enter(fn, args);
        break;
      }
      case "RETURN": {
        const result = stack.pop();
        stack.length = this.frames.pop().base;
        stack.push(result);
        break;
      }
      case "STOP": this.done = true; break;
      default: throw new Error(`Unknown instruction ${op}`);
    }
  }

  place(list, i) {
    if (!Array.isArray(list)) fail(`${type(list)[0].toUpperCase()}${type(list).slice(1)} has no places to look in.`);
    if (!Number.isInteger(i)) fail("A place in a list must be a whole number.");
    if (i < 0 || i >= list.length) fail(`There is no place ${i}. The list has ${list.length} ${list.length === 1 ? "item" : "items"}, counted from 0.`);
    return i;
  }
}

/** Runs a program to its end. */
export function run(source, limit = 1e6) {
  const machine = new Machine(compile(source));
  while (machine.step()) if (machine.steps >= limit) throw new YantraError("The program runs for too long.");
  return machine;
}
