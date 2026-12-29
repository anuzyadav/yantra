# Yantra यन्त्र

[![tests](https://github.com/anuzyadav/yantra/actions/workflows/tests.yml/badge.svg)](https://github.com/anuzyadav/yantra/actions/workflows/tests.yml)

A small programming language with its own compiler, and a window into the machine that runs it.

**[Watch a program run](https://anuzyadav.github.io/yantra/)**

[![A Fibonacci program running, with its instructions, stack and calls](preview.jpg)](https://anuzyadav.github.io/yantra/)

```
fn fib(n) {
  if n < 2 { return n }
  return fib(n - 1) + fib(n - 2)
}

print(fib(10))
```

## How it works

Everything is in [`language.js`](language.js), with no libraries:

1. **Tokens.** The text is cut into words, numbers and signs. Names can be in any script, so `नाम = 1` works.
2. **Instructions.** The compiler reads the tokens once and writes code for a stack machine. Precedence climbing makes `2 + 3 * 4` come out right.
3. **The machine.** It runs one instruction at a time, with a stack for values and a frame for each call. That is why the page can pause at any point and show you what is inside.

The language has numbers, text, lists, functions, `if`, `while`, `break`, `continue`, `and` and `or`. Mistakes are explained with the line where they happened.

## How it is tested

The tests compare 2,000 random sums with JavaScript, check that every kind of mistake names the right line, and check that the stack is empty when a program ends.

It is made for learning. Functions cannot be made inside other functions, and there are no modules.

```
npm start   # then open http://localhost:8000
npm test
```

Fonts: JetBrains Mono, and Rozha One by Indian Type Foundry, SIL Open Font License 1.1.

Developed by [Anuz Yadav](https://www.instagram.com/anuzz_yadu/). MIT licence.
