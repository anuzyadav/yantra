// Developed by Anuz Yadav, https://www.instagram.com/anuzz_yadu
import { Machine, YantraError, compile, show } from "./language.js";

const $ = (id) => document.getElementById(id);
const EXAMPLES = {
  "Mountains": `# Draws a small Himalaya
let peaks = [2, 5, 3, 8, 6, 4]
let row = 8
while row > 0 {
  let line = ""
  let i = 0
  while i < len(peaks) {
    if peaks[i] >= row { line = line + "^^" }
    else { line = line + "  " }
    i = i + 1
  }
  print(line)
  row = row - 1
}`,
  "Fibonacci": `# A function that calls itself
fn fib(n) {
  if n < 2 { return n }
  return fib(n - 1) + fib(n - 2)
}

let i = 0
while i < 10 {
  print("fib", i, "=", fib(i))
  i = i + 1
}`,
  "Sorting": `# Bubble sort
fn sort(list) {
  let end = len(list)
  while end > 1 {
    let i = 1
    while i < end {
      if list[i - 1] > list[i] {
        let keep = list[i]
        list[i] = list[i - 1]
        list[i - 1] = keep
      }
      i = i + 1
    }
    end = end - 1
  }
  return list
}

print(sort([8, 3, 5, 1, 9, 2]))`,
  "Primes": `# Numbers that nothing divides
let found = []
let n = 2
while len(found) < 12 {
  let i = 0
  let prime = true
  while i < len(found) {
    if n % found[i] == 0 {
      prime = false
      break
    }
    i = i + 1
  }
  if prime { push(found, n) }
  n = n + 1
}
print(found)`,
  "A mistake": `# Mistakes are explained
let shops = ["tea", "salt"]
print(shops[0])
print(shops[2])`,
};

let machine = null;
let rows = new Map();
let running = false;
let carry = 0;

function prepare() {
  running = false;
  machine = null;
  $("problem").textContent = "";
  $("list").replaceChildren();
  rows = new Map();
  try {
    const program = compile($("code").value);
    machine = new Machine(program);
    for (const fn of program) {
      const title = document.createElement("li");
      title.className = "name";
      title.textContent = fn === program[0] ? "main" : `fn ${fn.name}(${fn.params.join(", ")})`;
      $("list").append(title);
      fn.code.forEach((step, i) => {
        const row = document.createElement("li");
        const [number, arg] = [document.createElement("i"), document.createElement("b")];
        number.textContent = i;
        arg.textContent = step.arg === undefined ? "" : show(step.arg, true);
        row.append(number, step.op, arg);
        $("list").append(row);
        rows.set(step, row);
      });
    }
  } catch (problem) {
    explain(problem);
  }
  draw();
}

function explain(problem) {
  running = false;
  if (!(problem instanceof YantraError)) throw problem;
  $("problem").textContent = problem.line ? `Line ${problem.line}: ${problem.message}` : problem.message;
  mark(problem.line);
}

function mark(line) {
  $("mark").style.display = line ? "block" : "none";
  if (line) $("mark").style.top = `${12 + (line - 1) * 24 - $("code").scrollTop}px`;
}

let lit = null;
function draw() {
  lit?.classList.remove("on");
  $("run").textContent = running ? "Pause" : "Run";
  const next = machine?.upcoming;
  lit = rows.get(next) ?? null;
  if (lit) {
    lit.classList.add("on");
    const [box, top] = [$("list"), lit.offsetTop];
    if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 50) box.scrollTop = top - box.clientHeight / 2;
  }
  if (!$("problem").textContent) mark(next && machine.steps ? next.line : null);
  const block = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  $("stack").replaceChildren(...(machine?.stack ?? []).slice(-14).map((v) => block("div", show(v, true))));
  $("calls").replaceChildren(...(machine?.frames ?? []).slice(-5).reverse().map(({ fn, slots }) => block("li", `${fn.name}  ${slots.map((v) => show(v, true)).join("  ")}`)));
  const text = (machine?.out ?? []).slice(-300).join("\n");
  if ($("out").textContent !== text) {
    $("out").textContent = text;
    $("out").scrollTop = 1e6;
  }
  $("count").textContent = machine?.steps ? `${machine.steps.toLocaleString("en")} steps${machine.done ? ", finished" : ""}` : "";
}

function advance(count) {
  try {
    while (count-- > 0 && machine.step());
    if (machine.done) running = false;
  } catch (problem) {
    explain(problem);
  }
  draw();
}

function frame() {
  if (running) {
    // From about 2 steps a second to 6,000 in every frame.
    carry += 0.03 * 200000 ** ($("speed").value / 100);
    const count = Math.floor(carry);
    carry -= count;
    if (count) advance(count);
  }
  requestAnimationFrame(frame);
}

$("run").addEventListener("click", () => {
  if (!machine || machine.done) prepare();
  if (!machine) return;
  running = !running;
  draw();
});
$("step").addEventListener("click", () => {
  if (!machine || machine.done) prepare();
  running = false;
  if (machine) advance(1);
});
$("reset").addEventListener("click", prepare);
$("code").addEventListener("input", prepare);
$("code").addEventListener("scroll", () => mark($("problem").textContent.match(/^Line (\d+)/)?.[1] ?? (machine?.steps ? machine.upcoming?.line : null)));
$("code").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) $("run").click();
});
for (const name of Object.keys(EXAMPLES)) $("example").add(new Option(name));
$("example").addEventListener("change", () => {
  $("code").value = EXAMPLES[$("example").value];
  $("code").scrollTop = 0;
  prepare();
});
$("code").value = EXAMPLES.Mountains;
prepare();
frame();
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) $("run").click();
