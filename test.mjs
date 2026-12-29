// Developed by Anuz Yadav, https://www.instagram.com/anuzz_yadu
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, run, tokens } from "./language.js";

const says = (code, ...lines) => assert.deepEqual(run(code).out, lines);
const fails = (code, message, line) => assert.throws(() => run(code), (e) => {
  assert.match(e.message, message);
  if (line) assert.equal(e.line, line);
  return true;
});

test("reads words, numbers, text and comments", () => {
  assert.deepEqual(tokens('नाम = 1.5 # hi\n"a\\"b"').map((t) => [t.kind, t.value, t.line]), [
    ["name", "नाम", 1], ["=", "=", 1], ["number", 1.5, 1], ["text", 'a"b', 2], ["end", "the end of the program", 2]]);
});

test("sums follow the rules of school", () => {
  says("print(2 + 3 * 4, (2 + 3) * 4, 10 - 4 - 3, -2 * -3, -7 % 3)", "14 20 3 6 2");
  says("print(1 + 1 == 2 and 3 > 2, 1 < 2 == true, !nil, !0)", "true true true false");
});

test("agrees with JavaScript on 2,000 random sums", () => {
  let seed = 11;
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const make = (deep) => (deep && pick(4) ? `(${make(deep - 1)}) ${"+-*"[pick(3)]} ${make(deep - 1)}` : String(pick(20)));
  for (let i = 0; i < 2000; i++) {
    const sum = make(4);
    assert.equal(Number(run(`print(${sum})`).out[0]) + 0, Function(`return ${sum}`)() + 0, sum);
  }
});

test("and, or stop early", () => {
  says("fn loud(v) { print(v)\nreturn v }\nprint(loud(false) and loud(1), loud(2) or loud(3), nil or 5)", "false", "2", "false 2 5");
});

test("names live inside their block", () => {
  says("let a = 1\nif true { let a = 2\nprint(a) }\nprint(a)\nlet i = 0\nwhile i < 2 { let b = i\ni = i + 1 }\nprint(i)", "2", "1", "2");
  fails("if true { let a = 1 }\nprint(a)", /called "a"/, 2);
  fails("let a = 1\nlet a = 2", /already exists/, 2);
});

test("loops can stop and skip", () => {
  says("let i = 0\nwhile true {\n i = i + 1\n if i % 2 == 0 { continue }\n if i > 7 { break }\n print(i)\n}", "1", "3", "5", "7");
});

test("functions call themselves, each other and ones made later", () => {
  says("print(even(10), fib(15))\nfn even(n) { if n == 0 { return true }\n return odd(n - 1) }\nfn odd(n) { if n == 0 { return false }\n return even(n - 1) }\nfn fib(n) { if n < 2 { return n }\n return fib(n - 1) + fib(n - 2) }", "true 610");
  says("fn twice(f, x) { return f(f(x)) }\nfn add3(x) { return x + 3 }\nprint(twice(add3, 1), twice)", "7 fn twice");
  says("fn nothing() { }\nprint(nothing())", "nil");
});

test("lists and text", () => {
  says('let a = [1, [2, "x"]]\na[1][0] = 9\npush(a, "हिमाल")\nprint(a, len(a), len("🏔a"), "नेपाल"[0], pop(a))', '[1, [9, "x"]] 3 2 न हिमाल');
  says("let a = [1]\npush(a, a)\nprint(a)", "[1, [...]]");
  says("print([\n 1\n + 2,\n 3\n])", "[3, 3]");
});

test("mistakes name the line and the reason", () => {
  fails("let a = 1\nprint(a / 0)", /divide by zero/, 2);
  fails("let a = [1]\n\na[1] = 2", /no place 1.*1 item/, 3);
  fails('print(1 - "a")', /two numbers, not a number and text/, 1);
  fails("fn f(a) { }\nf()", /needs 1 value, not 0/, 2);
  fails("nil()", /This is nil/);
  fails('let s = "abc', /closing quote/);
  fails("if true {\nprint(1)", /"}" is missing/, 2);
  fails("let a = 1 let b = 2", /new line/);
  fails("break", /inside a loop/);
  fails("1 = 2", /Only a name/);
  fails("print(@)", /"@" does not belong/);
  fails("fn f() { f() }\nf()", /Too many calls/);
  fails("while true { }", /too long/);
});

test("the stack is empty when a program ends", () => {
  const machine = run("fn f(n) { while true { if n > 3 { return n }\n n = n + 1 } }\nlet i = 0\nwhile i < 50 { f(i)\n[i, f(1)]\ni = i + 1 }");
  assert.equal(machine.stack.length, 0);
  assert.equal(machine.frames.length, 1);
});

test("compiles to the instructions we expect", () => {
  assert.deepEqual(compile("let a = 1 + 2 * 3")[0].code.map(({ op, arg }) => (arg === undefined ? op : `${op} ${arg}`)),
    ["PUSH 1", "PUSH 2", "PUSH 3", "MUL", "ADD", "STORE 0", "STOP"]);
});
