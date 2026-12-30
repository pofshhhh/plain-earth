# Plain Earth

NASA's maps in plain words, for people who find scientific maps hard to read. Six maps stand up in 3D on a globe you can
turn and zoom. One rule everywhere: taller and brighter means more. Pick a place and get one plain sentence about it.

    npm install
    npm start        # http://localhost:4400
    npm test
    npm run build    # makes public/app.js; publish the public folder

- `src/topics.js`: every word on the page, the colours, and the tour stops
- `src/globe.js`: the 3D globe (three.js)
- `src/read.js`: which place is this, how much is here, how does it compare
- `tools/build.py`: turns NASA's coloured pictures and films back into numbers (`public/data`). It needs `tools/raw` and
  NASA's own films, which are too big for this repository; the site itself needs neither.

Data: NASA's Scientific Visualization Studio (SVS 5313, 5176, 5533, 5011, 5669), NASA/JPL MUR sea
surface temperature through NASA GIBS, and NASA Blue Marble. Borders and towns:
Natural Earth. Values are read from picture colours, so they compare places; they are not instrument readings.
The air, lightning and dust maps start from pictures prepared by the team behind Hearth (NASA Space Apps 2026, Ulaanbaatar).
Built with help from an AI coding assistant.
Not an official NASA product.
