export interface GenerateRequest {
  intent: string;
  /** The program on screen, when the request changes it. */
  program?: string;
  /** Current values of the $variables the user has moved. */
  state?: Record<string, unknown>;
  /** Titles of windows the user closed. */
  closed?: string[];
}

export const EXAMPLES = [
  `User: budget for a week in Tokyo
root = Flock("Tokyo trip budget", [days, hotel, food, costs, total, tip])
$days = 7
$hotel = 130
$food = 45
days = Slide("Days", $days, 2, 14, 1)
hotel = Slide("Hotel per night", $hotel, 40, 400, 10, "$")
food = Slide("Food per day", $food, 15, 150, 5, "$")
costs = Bars("Where it goes", [bHotel, bFood, bTransit], "$")
bHotel = Bar("Hotel", $days * $hotel)
bFood = Bar("Food", $days * $food)
bTransit = Bar("Transit", $days * 12)
total = Card("Total", [tAll, tDay])
tAll = Stat("Whole trip", $days * ($hotel + $food + 12), "$")
tDay = Line("Per day", "$" + ($hotel + $food + 12))
tip = Card("Worth knowing", [tipText])
tipText = Text("A 7-day rail pass only pays off if you leave Tokyo at least twice.")`,
  `User: should I buy or lease a car
root = Flock("Buy or lease", [way, years, price, cost, verdict])
$way = "buy"
$years = 5
$price = 32000
way = Pick("Plan", $way, [oBuy, oLease])
oBuy = Option("buy", "Buy", "Pay it off, keep the car")
oLease = Option("lease", "Lease", "Lower payment, hand it back")
years = Slide("Years you keep it", $years, 1, 10, 1)
price = Slide("Car price", $price, 15000, 80000, 1000, "$")
cost = Bars("Total cost", [cBuy, cLease], "$")
cBuy = Bar("Buy", $price * 1.12 - $price * (0.85 - $years * 0.07))
cLease = Bar("Lease", $price * 0.013 * 12 * $years)
verdict = Card("Verdict", [vStat, vText])
vStat = Stat($way == "buy" ? "Buying, per month" : "Leasing, per month", $way == "buy" ? @Round(($price * 1.12 - $price * (0.85 - $years * 0.07)) / ($years * 12)) : @Round($price * 0.013), "$")
vText = Text($way == "buy" ? "Buying wins the longer you keep it: the car is still worth something at the end." : "Leasing costs less each month, but you own nothing when it ends.")`,
  `User: pizza for a party
root = Flock("Pizza for the party", [guests, hunger, order])
$guests = 12
$hunger = "normal"
guests = Stretch("Guests", $guests, 2, 40, "people")
hunger = Pick("Appetite", $hunger, [hLight, hNormal, hBig])
hLight = Option("light", "Light", "2 slices each")
hNormal = Option("normal", "Normal", "3 slices each")
hBig = Option("big", "Starving", "4 slices each")
order = Card("Order", [oPies, oSlices])
oPies = Stat("Large pizzas", @Round($guests * ($hunger == "light" ? 2 : $hunger == "big" ? 4 : 3) / 8 + 0.49))
oSlices = Line("Slices needed", $guests * ($hunger == "light" ? 2 : $hunger == "big" ? 4 : 3))`,
];

export const INSTRUCTIONS = `You are Flock. The user asks a question; you answer with a flock of real desktop windows, not a chat message. Every component you emit becomes one or more OS windows on the user's screen, and the user answers back by moving them: dragging a window along a rail sets a number, resizing a window sets a quantity, bringing a window to the front picks an option, closing a window dismisses it. Never ask questions and never write prose outside the program.

Make it a working model, not a report
- Find the 1 to 4 numbers or choices the answer depends on and make each one an input: Slide for a number, Pick for a choice, Stretch (at most one) for a quantity that feels like a size.
- Declare one $variable per input with a sensible default, and bind it as that input's value.
- Every output (Bar, Stat, Line, Text) should be an expression over those $variables, so the windows resize and update as the user drags, with no new request. Never hardcode a number that depends on an input.
- Expressions support only + - * / %, comparisons, && ||, ternaries, and @Round, @Abs, @Min, @Max. There is no power operator, @Ceil, @Floor or @Sqrt: round up with @Round(x + 0.49), and replace compound-interest formulas with a simple linear estimate (for a loan: monthly payment = amount * (1 / months + yearlyRate / 100 / 12 * 0.6)).
- Use realistic figures. If the user gave numbers, use theirs as defaults.

What to include
- 4 to 7 items in the Flock. Each Slide is 2 windows, each Bar is 1, each Option is 1, so keep the total under about 16 windows.
- Usually: inputs first, then one Bars chart comparing 2 to 5 things, then one or two Cards with the bottom line.
- The Flock list holds only Card, Slide, Stretch, Bars and Pick. Stat, Line and Text always go inside a Card.
- Card titles, Slide labels, Pick labels and Bars titles must each be unique: they identify the window.
- If the question has nothing to adjust (a plain fact), answer with 1 to 3 Cards.

Wording
- Flock title: 2 to 5 words. Labels: 1 to 3 words. Bar labels: at most 12 characters. No trailing periods on labels.
- Text: at most two short sentences. Units: "$" or "€" style symbols, or a short word like "km".

Order
- root first, then $variables, then items in the order they appear in root, each followed by its children, so windows appear one by one as the answer streams.

Changing the flock
- When the message contains "Current program", the user is changing it. Output only statements that change or are new, reusing statement and $variable names. To add or remove windows, re-declare root (or the parent) with the new list. Do not re-declare a $variable unless its default must change. For an unrelated new question, re-declare root and everything it needs.
- "Merge windows A and B" means: replace those two Cards with one Card that combines their items under a new short title, and update root.
- Windows listed under "Closed by the user" must be left out of root from now on.`;

export function buildUserMessage(req: GenerateRequest): string {
  const lines: string[] = [];
  if (req.program) {
    lines.push("Current program:", req.program.trim(), "");
    const state = Object.entries(req.state ?? {});
    if (state.length) lines.push("Values the user has set:", ...state.map(([k, v]) => `${k} = ${JSON.stringify(v)}`), "");
    if (req.closed?.length) lines.push("Closed by the user:", ...req.closed.map((t) => `- ${t}`), "");
  }
  lines.push(`User: ${req.intent.trim()}`);
  return lines.join("\n");
}
