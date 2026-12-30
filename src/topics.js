// What each map means, in plain words. Every place named in `stops` was checked against the maps in public/data.
// v is a map value, 0 to 1. `real` turns it into the topic's own number (amount, or degrees C).
// ramp: colours from "a little" to "a lot"; brighter and taller always mean more.

const brighter = (x) => (x >= 3.5 ? "Much brighter: more than three times the light it had in 2012."
  : x >= 2.5 ? "Much brighter: about three times the light it had in 2012."
  : x >= 1.75 ? "Brighter: about twice the light it had in 2012." : "Brighter than it was in 2012.");
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthly = (name, from, length) => Array.from({ length }, (_, i) => {
  const y = from + Math.floor(i / 12), m = i % 12;
  return { file: `${name}-${y}-${String(m + 1).padStart(2, "0")}`, label: `${months[m]} ${y}` };
});
const elNino = monthly("elnino", 2025, 23);
elNino[22].label = "Early November 2026";
const deg = (t) => `${Math.abs(t).toFixed(1)}°`;

export const topics = [
  {
    id: "elnino",
    name: "Sea fever",
    question: "Is the sea hotter than it should be?",
    answer: "The sea has a normal temperature for every day of the year. Red ridges are warmer than that, blue dips are cooler. In late 2026 a long strip of the Pacific is more than 3 degrees too warm. That is El Niño, and it moves rain and heat around the whole planet.",
    ramp: ["#86cbff", "#2f86e6", "#1c3f6e", "#565b63", "#8c2f2a", "#e84a36", "#ff9a70"],
    ends: ["4° too cool", "Normal", "4° too warm"],
    twoSided: true, mask: "elnino-mask", none: "This is land or ice. Try a place at sea.",
    real: (v) => v * 8 - 4,
    frames: elNino, start: 21, time: true, unit: "°C from normal",
    split: [9, 21],
    home: [-135, 4, 4.5],
    say: (t) => Math.abs(t) < 0.5 ? "The sea here is about as warm as it normally is."
      : t >= 3.8 ? "The sea here is about 4° too warm, or even more: this is the top of NASA's scale."
      : `The sea here is ${deg(t)} ${t > 0 ? "warmer" : "cooler"} than normal${Math.abs(t) >= 2 ? ". For a sea, that is a lot" : ""}.`,
    stops: [
      { title: "A quiet year first", at: [-145, 0, 3.5], frame: 10, text: "November 2025. The middle of the Pacific is a little cooler than normal, by about 0.7 degrees." },
      { title: "The warm strip appears", at: [-120, 0, 3.3], frame: 16, text: "May 2026. The same water is now 1.4 degrees too warm, and the heat runs along the equator like a road." },
      { title: "El Niño at full strength", at: [-130, 0, 3.4], frame: 21, text: "October 2026. On average the middle of the Pacific is 3.2 degrees too warm, and this spot even more. Clouds and storms follow warm water, so rain moves with it: some countries flood, others dry out." },
      { title: "Off the coast of Peru", at: [-84, -5, 2.1], frame: 21, text: "The water here is at least 4 degrees too warm, the very top of NASA's scale. Warm water pushes the fish away and brings heavy rain to a dry coast." },
    ],
    source: { name: "NASA sea surface temperature anomaly film", url: "https://svs.gsfc.nasa.gov/5176/" },
    care: "Monthly averages of every second day of NASA's film, read back from its colours. November 2026 is the first days only. NASA's scale stops at 4 degrees, so hotter water also shows as 4.",
  },
  {
    id: "lights",
    name: "City lights",
    question: "Where do people leave the lights on?",
    answer: "Satellites can see our lamps from space. The brightest spots are big cities. On these maps the world has about a third more light in 2023 than in 2012, but some places went the other way.",
    ramp: ["#3b2a12", "#a8691c", "#f2b04a", "#ffdf9c", "#fff8e6"],
    ends: ["Dark", "Some towns", "Big city"],
    mask: "lights-mask", none: "This is open sea or ice. Try a place on land.",
    gamma: 2, least: 0.0008, night: true, tall: 0.03, clear: [0.04, 0.3],
    frames: Array.from({ length: 12 }, (_, i) => ({ file: `lights-${2012 + i}`, label: String(2012 + i) })), start: 11, time: true, unit: "light",
    split: [0, 11],
    ask: "Which city gives off more light at night?",
    home: [60, 28, 4.5],
    rank: ["darkest", "brightest"], over: "places on land",
    say: (v, all) => {
      if (v < 0.0008) return all[0] > 0.002 ? "Dark now. In 2012 there was light here." : "Almost no lamps here that a satellite can see.";
      const x = v / Math.max(all[0], 1e-5);
      return x > 1.25 ? (all[0] < 0.005 ? "Brighter than it was in 2012, but still only a few lamps." : brighter(x))
        : x < 0.55 ? "Much dimmer: only about half the light it had in 2012, or less."
        : x < 0.8 ? "Dimmer than it was in 2012."
        : "About as bright as it was in 2012.";
    },
    stops: [
      { title: "Northern India lights up", at: [82.5, 25.5, 1.75], frame: 11, text: "This area gives off about three times the light it did in 2012. In these years, millions of homes in India were connected to electricity." },
      { title: "Ukraine goes dark", at: [30.5, 50.4, 1.65], frame: 10, text: "In 2022 Kyiv loses about two thirds of its light in a single year, and much of the country goes black. That was the year of Russia's full invasion, with power stations hit and long blackouts." },
      { title: "Northern France gets dimmer", at: [1.5, 49.5, 1.55], frame: 11, text: "About half the light of 2012 is left here. Less light does not have to mean trouble. Many French towns now switch street lamps off late at night. New LED lamps also waste less light, and give off some blue light this satellite cannot see." },
      { title: "The gap in Korea", at: [126.5, 40.5, 1.55], frame: 11, text: "South Korea is bright. The dark land to the north is North Korea, where few places have lamps on at night." },
    ],
    source: { name: "NASA Black Marble: change in night lights, 2012 to 2023", url: "https://svs.gsfc.nasa.gov/5313/" },
    care: "Brightness is read from NASA's pictures, not from the raw satellite numbers. It is right for comparing places and years, not for measuring electricity.",
  },
  {
    id: "air",
    name: "Dirty air",
    question: "Where is the air hard to breathe?",
    answer: "The tall orange areas had the dirtiest air in the summer of 2024. Two things cause most of it: burning forests and fields, and crowded cities with traffic and factories. Wind then carries it to people who did not make it.",
    ramp: ["#43231a", "#a8431f", "#f07a3c", "#ffb68a", "#ffecdf"],
    ends: ["Clean", "Dusty", "Dirtiest"],
    mask: "air-mask", none: "No reading here.",
    clear: [0.08, 0.4],
    frames: [
      { file: "air-pm", label: "Tiny specks", text: "Specks of dust and smoke, about 30 times thinner than a hair. They get deep into your lungs. Scientists call them PM2.5." },
      { file: "air-co", label: "Smoke gas", text: "The gas that comes off anything burning: forests, stoves, car engines. Scientists call it carbon monoxide." },
    ], start: 0,
    ask: "Which city had dirtier air in the summer of 2024?",
    home: [95, 25, 4.5],
    rank: ["cleanest", "dirtiest"], over: "places on Earth",
    say: (v, all, r) => r > 0.97 ? "Some of the dirtiest air on Earth that summer." : r > 0.85 ? "Dirty air, worse than most of the world."
      : r > 0.6 ? "A bit dirtier than most places, but far from the worst." : r > 0.3 ? "Fairly clean air." : "Very clean air.",
    stops: [
      { title: "Siberia: no city needed", at: [125, 57, 2.1], frame: 0, text: "Some of the dirtiest air on this map is over a forest where hardly anyone lives. The forest was on fire." },
      { title: "Central Africa's burning season", at: [20, -8, 2.3], frame: 1, text: "At this time of year farmers burn dry fields to clear them. The smoke covers several countries at once." },
      { title: "Eastern China", at: [116.4, 38, 1.7], frame: 0, text: "Around Beijing the air is dirtier than in 99 out of 100 places. Here it comes from traffic, factories and power stations." },
      { title: "Ulaanbaatar: check the season", at: [106.9, 47.9, 1.6], frame: 0, text: "It looks fine here, but this is a summer map. Ulaanbaatar's heavy smog comes in winter, when homes burn coal to keep warm. Always ask when a map was made." },
    ],
    source: { name: "NASA GEOS-CF air quality model, July and August 2024", url: "https://svs.gsfc.nasa.gov/5533/" },
    care: "This is a computer model of the air, not a sensor in your street. Levels are read from NASA's colours, so they show which place is worse, not how many micrograms.",
  },
  {
    id: "sea",
    name: "Warm seas",
    question: "How warm is the water?",
    answer: "The brighter and taller the sea, the warmer it is: from almost freezing near the poles to about 30 degrees near the equator. The sea stores the Sun's heat and carries it around the world. Press play to watch five years go by, month by month.",
    ramp: ["#0c2f45", "#0c5069", "#0d7f8a", "#2fb39c", "#e9ffc9"],
    ends: ["0° icy", "16° cold swim", "32° like a bath"],
    mask: "sea-mask", none: "This is land or ice. Try a place at sea.",
    real: (v) => v * 32, solid: true, tall: 0.06,
    frames: monthly("sea", 2022, 60), start: 59, time: true, unit: "°C",
    split: [9, 57],
    home: [-50, 18, 4.5],
    say: (t) => `${Math.round(t)}°C. ` + (t >= 28 ? "As warm as a heated pool. Big storms feed on water like this." : t >= 24 ? "You could swim all day." : t >= 18 ? "Fresh, but fine for a swim."
      : t >= 10 ? "Cold enough to make you gasp." : "Dangerously cold after a few minutes."),
    stops: [
      { title: "Warm all year round", at: [150, 2, 2.8], frame: 57, text: "North of New Guinea the sea is about 30 degrees in every month of these five years, as warm as a heated pool." },
      { title: "A warm river in the sea", at: [-66, 37.5, 2.0], frame: 54, text: "July 2026. The Gulf Stream carries warm water up from Florida. Here it is about 26 degrees. Off Newfoundland, a short trip north, it is about 10." },
      { title: "The cool strip", at: [-125, 0, 2.9], frame: 9, text: "October 2022. On the equator, yet cooler than its surroundings: wind pulls cold, deep water up here. This spot is 24 degrees. When El Niño comes, this almost stops: in December 2026 the same spot is 30 degrees. Press play to watch the strip fade." },
    ],
    source: { name: "NASA/JPL MUR sea surface temperature, 2022 to 2026", url: "https://doi.org/10.5067/GHGMR-4FJ04" },
    care: "Satellite measurements, with the gaps under clouds filled in by NASA's computers. Each month is the average of three days. The scale stops at 0 and 32 degrees, and water that is frozen over shows as 0.",
  },
  {
    id: "lightning",
    name: "Lightning",
    question: "Where does lightning strike most?",
    answer: "Lightning loves hot, damp land. The tall ridge over Central Africa saw the most between 2017 and 2023. Out at sea there is almost none.",
    ramp: ["#152a5c", "#3257c9", "#7f9dff", "#c6d3ff", "#f7f9ff"],
    ends: ["Almost never", "Sometimes", "All the time"],
    mask: "lightning-mask", none: "The space station does not fly over this far north or south, so nobody was counting.",
    gamma: 2, clear: [0.06, 0.35],
    frames: [{ file: "lightning-all", label: "2017 to 2023, added up" }], start: 0,
    ask: "Where does lightning strike more often?",
    home: [20, 5, 4.5],
    rank: ["quietest", "stormiest"], over: "places the station can see",
    say: (v, all, r) => r > 0.97 ? "One of the stormiest places on Earth." : r > 0.92 ? "Lightning is common here." : r > 0.6 ? "Lightning now and then." : "Lightning is rare here.",
    stops: [
      { title: "Central Africa", at: [26, -1, 2.5], frame: 0, text: "Hot sun, wet forest and rising air build storms here on most days of the year." },
      { title: "The empty ocean", at: [-120, -20, 3.2], frame: 0, text: "Plenty of water, hardly any lightning. The sea warms up slowly, so air above it rises more gently than over hot land." },
      { title: "The Sahara: hot but dry", at: [12, 24, 2.4], frame: 0, text: "Heat alone is not enough. Without damp air there are few storm clouds, so the desert stays low between stormy lands." },
    ],
    source: { name: "NASA Lightning Imaging Sensor on the space station", url: "https://svs.gsfc.nasa.gov/5011/" },
    care: "Added up from the yellow dots in NASA's film. The station spends more time near 50 degrees north and south, so storms there look a little more common than they are.",
  },
  {
    id: "dust",
    name: "Travelling dust",
    question: "How far can dust travel?",
    answer: "Across an ocean. This is one moment, 19 August 2025. Desert sand from the Sahara is on its way to the Caribbean, and no border stops it.",
    ramp: ["#33204a", "#7a48b0", "#b98af0", "#dcc3ff", "#faf5ff"],
    ends: ["None", "Some", "Thickest"],
    mask: "dust-mask", none: "Too close to the pole: ice and dust look the same in this picture.",
    gamma: 2, clear: [0.06, 0.4], least: 0.05,
    frames: [
      { file: "dust-dust", label: "Desert dust", text: "Fine sand lifted by the wind." },
      { file: "dust-black-carbon", label: "Soot", text: "Black smoke from fires and engines." },
      { file: "dust-sea-salt", label: "Sea salt", text: "Salt thrown up by wind and waves. It draws the storms for you." },
      { file: "dust-sulfate", label: "Haze", text: "Haze from burning coal and oil, and from volcanoes. Scientists call it sulfate." },
    ], start: 0,
    home: [-25, 18, 4.5],
    rank: ["clearest", "thickest"], over: "places on Earth",
    say: (v) => v < 0.002 ? "None of it here at that moment." : v < 0.05 ? "Only a trace of it here at that moment."
      : v < 0.25 ? "A little of it in the air here." : v < 0.5 ? "A lot of it in the air here." : "One of the thickest spots on Earth at that moment.",
    stops: [
      { title: "It starts in the Sahara", at: [-8, 22, 2.3], frame: 0, text: "Wind lifts fine sand high into the sky over West Africa." },
      { title: "It reaches the Caribbean", at: [-59.5, 19.5, 2.4], frame: 0, text: "The same cloud, about 5,000 kilometres from the desert. People here can wake up to a hazy sky made of African sand." },
      { title: "A hurricane, drawn in salt", at: [-72, 27, 1.7], frame: 2, text: "This bright swirl is Hurricane Erin. Its wind tears salt off the waves, so the salt shows you the storm." },
      { title: "Smoke over Central Africa", at: [17, -6, 2.3], frame: 1, text: "The thickest soot on Earth that day, from burning fields and forests." },
    ],
    source: { name: "NASA GEOS aerosols, 19 August 2025", url: "https://svs.gsfc.nasa.gov/5669/" },
    care: "One moment in a computer model, not an average. Each kind is compared with its own thickest place, so do not compare soot with salt.",
  },
];

// The film: the best stops, in an order that tells one story. [topic, stop]
export const film = [["elnino", 0], ["elnino", 2], ["sea", 1], ["dust", 1], ["dust", 2], ["air", 0], ["lightning", 0], ["lights", 1], ["lights", 0]];
