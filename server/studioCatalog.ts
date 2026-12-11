import type { Channel, ChannelCategory, ShortVideo, VideoQuality } from '../src/types/reels.js';

export type SceneVisualMode =
  | 'study-earth-layers'
  | 'study-gravity-orbit'
  | 'study-solar-panel'
  | 'study-water-cycle'
  | 'study-tectonic-plates'
  | 'study-photosynthesis'
  | 'cartoon-astro-cat'
  | 'cartoon-robobuddy-skate'
  | 'cartoon-slime-dragon'
  | 'cartoon-owl-potion'
  | 'cartoon-pixel-knight'
  | 'cartoon-turbo-turtle'
  | 'music-neon-synthwave'
  | 'music-lofi-rain'
  | 'music-sunbeam-pop'
  | 'music-starlight-chiptune'
  | 'music-ocean-ambient'
  | 'music-electric-edm'
  | 'tech-four-stroke'
  | 'tech-electric-motor'
  | 'tech-airplane-lift'
  | 'tech-jet-turbine'
  | 'tech-binary-chip'
  | 'tech-regen-brake'
  | 'nature-deep-jelly'
  | 'nature-alpine-aurora'
  | 'nature-coral-reef'
  | 'nature-whale-migration'
  | 'nature-glacier-melt'
  | 'nature-rainforest-canopy'
  | 'food-iron-sear'
  | 'food-ramen-broth'
  | 'food-tokyo-street'
  | 'food-woodfire-bake'
  | 'food-espresso-crema'
  | 'food-matcha-whisk';

export type MusicPreset =
  | 'study-lofi'
  | 'cartoon-arcade'
  | 'synthwave-song'
  | 'chillhop-song'
  | 'indie-pop-song'
  | 'chiptune-song'
  | 'ambient-ocean'
  | 'edm-drop'
  | 'tech-pulse'
  | 'acoustic-kitchen';

export type GeminiVoiceName = 'Kore' | 'Charon' | 'Puck' | 'Fenrir' | 'Zephyr';

export interface StudioEpisodeScript {
  topic: string;
  subtitle: string;
  visualMode: SceneVisualMode;
  scenes: [string, string, string];
  keyFacts: [string, string, string];
  narrationScript: string;
  voiceName: GeminiVoiceName;
  voiceStyle: string;
  musicPreset: MusicPreset;
  bpm: number;
  palette: [string, string, string]; // [bgPrimary, accent, highlight]
}

export interface StudioChannelSeed {
  id: string;
  legacyAliasIds?: string[];
  name: string;
  handle: string;
  sourceUrl: string;
  category: ChannelCategory;
  featureHighlight: string;
  avatarUrl: string;
  description: string;
  totalAvailableCount: number;
  episodes: StudioEpisodeScript[];
  locations: string[];
}

export const QUALITY_SIZE_MULTIPLIER: Record<VideoQuality, number> = {
  '144p': 0.28,
  '240p': 0.48,
  '360p': 0.82,
  '480p': 1.35,
  original: 2.1,
};

export const STUDIO_CHANNELS: StudioChannelSeed[] = [
  {
    id: 'earth-science-academy',
    name: 'Earth & Science Academy',
    handle: '@earthacademy',
    sourceUrl: 'https://studio.infinitereels.app/@earthacademy',
    category: 'Study & Science',
    featureHighlight: 'Multi-scene diagrams · Teacher voice lessons · Study lo-fi audio',
    avatarUrl: '/api/media/poster/earth-science-academy/earth-science-academy-short-0001',
    description:
      'Interactive science explainers showing how Earth, gravity, solar cells, water cycles, and ecosystems actually work with animated cutaways and spoken narration.',
    totalAvailableCount: 960,
    locations: ['Planet Lab', 'Earth Science Desk', 'STEM Studio', 'Observatory Hub'],
    episodes: [
      {
        topic: "Inside Earth's 4 Layers",
        subtitle: 'Crust, Mantle, Liquid Outer Core & Solid Inner Core',
        visualMode: 'study-earth-layers',
        scenes: ['1. Outer Crust', '2. Magma Mantle', '3. Magnetic Iron Core'],
        keyFacts: ['Crust: 5–70 km', 'Mantle: Convection Flow', 'Core: 5,500°C Dynamo'],
        narrationScript:
          "How does Earth work inside? Beneath our thin rocky crust lies the flowing magma mantle. Deeper down, swirling liquid iron creates Earth's protective magnetic shield!",
        voiceName: 'Charon',
        voiceStyle: 'Clear, enthusiastic science teacher explaining visually',
        musicPreset: 'study-lofi',
        bpm: 88,
        palette: ['#071426', '#38bdf8', '#f97316'],
      },
      {
        topic: 'How Gravity Keeps Orbits',
        subtitle: 'Free-fall balance between sideways speed and Earth pull',
        visualMode: 'study-gravity-orbit',
        scenes: ['1. Gravity Pull', '2. Sideways Speed', '3. Stable Orbit'],
        keyFacts: ['Pull: 9.8 m/s²', 'Moon: 1.02 km/s', 'Curve Matches Earth'],
        narrationScript:
          'Why does the Moon never crash into Earth? Gravity pulls it inward while sideways speed carries it forward. Together, those two forces curve into an endless orbit!',
        voiceName: 'Kore',
        voiceStyle: 'Warm, articulate STEM educator',
        musicPreset: 'study-lofi',
        bpm: 92,
        palette: ['#090d24', '#818cf8', '#facc15'],
      },
      {
        topic: 'How Solar Panels Make Power',
        subtitle: 'Photons knocking electrons across a silicon junction',
        visualMode: 'study-solar-panel',
        scenes: ['1. Sun Photons', '2. Electron Flow', '3. Clean Electricity'],
        keyFacts: ['Photons Hit Silicon', 'Electrons Jump Free', 'DC Current Powers Grid'],
        narrationScript:
          'How do solar panels turn sunlight into electricity? Tiny light packets called photons strike silicon layers, knocking electrons loose to flow as clean electric current!',
        voiceName: 'Charon',
        voiceStyle: 'Upbeat physics instructor',
        musicPreset: 'study-lofi',
        bpm: 96,
        palette: ['#081c24', '#fbbf24', '#22d3ee'],
      },
      {
        topic: 'How the Water Cycle Works',
        subtitle: 'Evaporation, condensation clouds, and mountain rainfall',
        visualMode: 'study-water-cycle',
        scenes: ['1. Ocean Vapor', '2. Cloud Cooling', '3. Mountain Rain'],
        keyFacts: ['Sun Heats Ocean', 'Vapor Condenses Cold', 'Rivers Return Water'],
        narrationScript:
          'Where does rain come from? Sunlight warms ocean water into invisible vapor that rises high, cools into fluffy droplets inside clouds, and falls back as fresh rain!',
        voiceName: 'Kore',
        voiceStyle: 'Clear, engaging Earth science narrator',
        musicPreset: 'study-lofi',
        bpm: 84,
        palette: ['#06202e', '#38bdf8', '#34d399'],
      },
      {
        topic: 'How Tectonic Plates Move',
        subtitle: 'Mantle heat currents drifting continents and building mountains',
        visualMode: 'study-tectonic-plates',
        scenes: ['1. Floating Plates', '2. Magma Push', '3. Quake & Ridge'],
        keyFacts: ['7 Major Plates', '2–10 cm Per Year', 'Builds Mountains'],
        narrationScript:
          'Did you know continents move like giant rafts? Rising heat in Earths mantle slowly pushes tectonic plates together, lifting mountain ranges and sparking earthquakes!',
        voiceName: 'Charon',
        voiceStyle: 'Authoritative yet friendly geography teacher',
        musicPreset: 'study-lofi',
        bpm: 90,
        palette: ['#1a0f12', '#fb7185', '#fb923c'],
      },
      {
        topic: 'How Leaves Make Oxygen',
        subtitle: 'Photosynthesis converting sunlight, CO2, and water into fuel',
        visualMode: 'study-photosynthesis',
        scenes: ['1. Sunlight + CO2', '2. Leaf Chloroplast', '3. Fresh Oxygen Out'],
        keyFacts: ['Takes CO2 & Water', 'Chlorophyll Absorbs Sun', 'Releases Oxygen'],
        narrationScript:
          'How do green plants feed the planet? Inside every leaf, tiny solar factories combine sunlight, water, and carbon dioxide to build sugar fuel and release fresh oxygen!',
        voiceName: 'Kore',
        voiceStyle: 'Bright biology teacher',
        musicPreset: 'study-lofi',
        bpm: 94,
        palette: ['#052116', '#4ade80', '#fde047'],
      },
    ],
  },
  {
    id: 'toonverse-cartoons',
    name: 'ToonVerse Cartoon Shorts',
    handle: '@toonverse',
    sourceUrl: 'https://studio.infinitereels.app/@toonverse',
    category: 'Entertainment & Cartoons',
    featureHighlight: '2D cartoon stories · Character voices & SFX · Arcade soundtrack',
    avatarUrl: '/api/media/poster/toonverse-cartoons/toonverse-cartoons-short-0001',
    description:
      'Original animated cartoon mini-films packed with funny adventures, expressive characters, sound effects, character voices, and lively background music.',
    totalAvailableCount: 1120,
    locations: ['Toon Galaxy', 'Pixel Kingdom', 'Slime Valley', 'Rocket Garage'],
    episodes: [
      {
        topic: "Astro Cat's Cheese Moon",
        subtitle: 'A hungry orange cat blasts off for cosmic cheddar',
        visualMode: 'cartoon-astro-cat',
        scenes: ['1. Rocket Launch!', '2. Dodge Meteors!', '3. Giant Cheese Moon!'],
        keyFacts: ['MEOW! 3-2-1 BLAST!', 'WHOOSH! Asteroid Dodge', 'YUM! Moon Cheddar'],
        narrationScript:
          'Meow! Captain Astro Cat fired up his turbo rocket! Whoosh past purple space rocks—and touchdown right on a giant wedge of delicious moon cheese!',
        voiceName: 'Puck',
        voiceStyle: 'Playful, expressive cartoon narrator full of excitement',
        musicPreset: 'cartoon-arcade',
        bpm: 132,
        palette: ['#1a0b2e', '#fb923c', '#facc15'],
      },
      {
        topic: 'RoboBuddy Skate Flip',
        subtitle: 'A clumsy robot tries a mega ramp 360 trick',
        visualMode: 'cartoon-robobuddy-skate',
        scenes: ['1. Roll Down Ramp', '2. Mega 360 Spin!', '3. Trophy Landing!'],
        keyFacts: ['BEEP BOOP! Ready!', 'BOING! High Air Flip', '10/10 Gold Landing'],
        narrationScript:
          'Beep boop! RoboBuddy hit the neon skate ramp at full speed! Boing—he spun three-sixty degrees in the air and nailed a shiny golden landing!',
        voiceName: 'Puck',
        voiceStyle: 'Energetic cartoon action announcer',
        musicPreset: 'cartoon-arcade',
        bpm: 128,
        palette: ['#0b132b', '#38bdf8', '#f43f5e'],
      },
      {
        topic: 'Bouncy Slime vs Dragon',
        subtitle: 'Tiny green jelly sneaks a golden star past a napping dragon',
        visualMode: 'cartoon-slime-dragon',
        scenes: ['1. Shh! Snoring Dragon', '2. Boing Grab Star!', '3. Victory Hop!'],
        keyFacts: ['Zzz... Dragon Asleep', 'SQUISH! Sneaky Hop', 'Star Unlocked!'],
        narrationScript:
          'Shhh! Little Bouncy Slime tiptoed past the snoring purple dragon. Boing, boing—one giant jelly leap and the golden star belongs to Slime!',
        voiceName: 'Zephyr',
        voiceStyle: 'Cheerful animated storybook voice',
        musicPreset: 'cartoon-arcade',
        bpm: 124,
        palette: ['#130b29', '#4ade80', '#c084fc'],
      },
      {
        topic: "Professor Owl's Potion",
        subtitle: 'One drop too many turns the lab into rainbow bubbles',
        visualMode: 'cartoon-owl-potion',
        scenes: ['1. Mix Cyan Potion', '2. Uh-Oh Fizz Boom!', '3. Rainbow Bubbles!'],
        keyFacts: ['HOOT! Two Drops...', 'SPLASH! Glowing Fizz', 'POP POP Rainbow!'],
        narrationScript:
          'Hoot hoot! Professor Owl mixed glowing cyan potion with sparkle dust. Fizz, pop, kaboom—suddenly the whole cartoon lab floated away in rainbow bubbles!',
        voiceName: 'Puck',
        voiceStyle: 'Whimsical cartoon professor voice',
        musicPreset: 'cartoon-arcade',
        bpm: 126,
        palette: ['#181036', '#f472b6', '#22d3ee'],
      },
      {
        topic: 'Pixel Knight & Ghost',
        subtitle: 'A brave tiny hero challenges a giggling glitch ghost',
        visualMode: 'cartoon-pixel-knight',
        scenes: ['1. Enter Dungeon', '2. Sword Slash Zap!', '3. Ghost Dance Party!'],
        keyFacts: ['Hero Draws Blade!', 'ZAP! Splits Into 3', 'Surprise Dance Off'],
        narrationScript:
          'Pixel Knight raised his glowing sword against the spooky dungeon ghost! Zap—instead of vanishing, the silly ghost split into three tiny dancing buddies!',
        voiceName: 'Puck',
        voiceStyle: 'Retro adventure game cartoon voice',
        musicPreset: 'chiptune-song',
        bpm: 136,
        palette: ['#0d1117', '#a855f7', '#38bdf8'],
      },
      {
        topic: 'Turbo Turtle Rockets',
        subtitle: 'Slow and steady? Not with twin jet boosters!',
        visualMode: 'cartoon-turbo-turtle',
        scenes: ['1. Slow Start Line', '2. Ignite Shell Jets!', '3. Checkered Flag Win!'],
        keyFacts: ['Wait For Signal...', 'VROOOM! Twin Jets', 'New Track Record!'],
        narrationScript:
          'Everyone laughed at Turbo Turtle at the starting line—until he pressed his secret red shell button! Vrooom—twin rocket flames blasted him straight to first place!',
        voiceName: 'Fenrir',
        voiceStyle: 'Excited cartoon sports commentator',
        musicPreset: 'cartoon-arcade',
        bpm: 138,
        palette: ['#0a192f', '#10b981', '#ef4444'],
      },
    ],
  },
  {
    id: 'pulsewave-music',
    name: 'PulseWave Music & Songs',
    handle: '@pulsewavemusic',
    sourceUrl: 'https://studio.infinitereels.app/@pulsewavemusic',
    category: 'Music & Songs',
    featureHighlight: 'Original multi-track songs · Beat-synced visuals · Live waveform stage',
    avatarUrl: '/api/media/poster/pulsewave-music/pulsewave-music-short-0001',
    description:
      'Original multi-instrument electronic, lo-fi, pop, and chiptune songs paired with beat-synced music video scenes, rotating vinyl stages, and live audio spectrums.',
    totalAvailableCount: 840,
    locations: ['Synth Stage', 'Vinyl Lounge', 'Laser Dome', '8-Bit Club'],
    episodes: [
      {
        topic: 'Neon Midnight Drive',
        subtitle: 'Synthwave Anthem · 118 BPM Stereo Mix',
        visualMode: 'music-neon-synthwave',
        scenes: ['Verse: City Lights', 'Chorus: Retro Sun', 'Outro: Bass Spectrum'],
        keyFacts: ['♪ Driving down the neon glow ♪', '♪ Feel the midnight bassline flow ♪', '118 BPM · Synthwave'],
        narrationScript:
          'Turn it up—this is Neon Midnight Drive! Feel the pulsing synthwave bass, crisp retro drums, and glowing horizon chords!',
        voiceName: 'Zephyr',
        voiceStyle: 'Smooth radio DJ & pop vocalist vibe',
        musicPreset: 'synthwave-song',
        bpm: 118,
        palette: ['#14082b', '#f43f5e', '#22d3ee'],
      },
      {
        topic: 'Rainy Lo-Fi Study Song',
        subtitle: 'Warm Rhodes Chords & Chillhop Drums · 84 BPM',
        visualMode: 'music-lofi-rain',
        scenes: ['Intro: Window Rain', 'Groove: Rhodes Loop', 'Chill: Tape Bounce'],
        keyFacts: ['♪ Soft raindrops on the glass ♪', '♪ Warm chords help the hours pass ♪', '84 BPM · Lo-Fi Chill'],
        narrationScript:
          'Drop into focus mode with Rainy Lo-Fi—warm electric piano chords, dusty snare swing, and gentle rain rhythm.',
        voiceName: 'Kore',
        voiceStyle: 'Calm, velvety late-night music host',
        musicPreset: 'chillhop-song',
        bpm: 84,
        palette: ['#0f172a', '#fbbf24', '#60a5fa'],
      },
      {
        topic: 'Sunbeam Horizon Song',
        subtitle: 'Upbeat Indie Dance Track · 122 BPM',
        visualMode: 'music-sunbeam-pop',
        scenes: ['Verse: Golden Dawn', 'Hook: Prism Drop', 'Bridge: Clap Groove'],
        keyFacts: ['♪ Chasing sunbeams in the sky ♪', '♪ Dancing till the night says bye ♪', '122 BPM · Indie Pop'],
        narrationScript:
          'Hands up for Sunbeam Horizon—bright major chords, funky bass guitar groove, and sunny clap-along energy!',
        voiceName: 'Zephyr',
        voiceStyle: 'Joyful, radiant music festival host',
        musicPreset: 'indie-pop-song',
        bpm: 122,
        palette: ['#24110b', '#fb923c', '#facc15'],
      },
      {
        topic: 'Starlight Arcade Song',
        subtitle: '8-Bit Chiptune Pop Jam · 130 BPM',
        visualMode: 'music-starlight-chiptune',
        scenes: ['Level 1: Pixel Beat', 'Boss Drop: Fast Arp', 'High Score Finale'],
        keyFacts: ['♪ Press start on the pixel beat ♪', '♪ Jump across the starry street ♪', '130 BPM · Chiptune'],
        narrationScript:
          'Press start! Starlight Arcade brings pure eight-bit square wave melodies and rapid cosmic arpeggios!',
        voiceName: 'Puck',
        voiceStyle: 'Hype arcade music announcer',
        musicPreset: 'chiptune-song',
        bpm: 130,
        palette: ['#0d0a26', '#c084fc', '#34d399'],
      },
      {
        topic: 'Deep Ocean Echo Song',
        subtitle: 'Shimmering Ambient Bell Melody · 96 BPM',
        visualMode: 'music-ocean-ambient',
        scenes: ['Dive: Sonar Pulse', 'Glow: Crystal Bells', 'Drift: Deep Pad'],
        keyFacts: ['♪ Echoes drift beneath the blue ♪', '♪ Shimmering waves wash over you ♪', '96 BPM · Ambient'],
        narrationScript:
          'Breathe deep and listen to Deep Ocean Echo—crystalline bell arpeggios floating over warm underwater bass.',
        voiceName: 'Kore',
        voiceStyle: 'Dreamy, serene vocal tone',
        musicPreset: 'ambient-ocean',
        bpm: 96,
        palette: ['#041a29', '#06b6d4', '#818cf8'],
      },
      {
        topic: 'Electric Sunrise Drop',
        subtitle: 'Festival EDM Bass & Lead Synth · 126 BPM',
        visualMode: 'music-electric-edm',
        scenes: ['Build: Snare Roll', 'DROP: Laser Stage!', 'Peak: Full Spectrum'],
        keyFacts: ['♪ Wait for the rise... 3-2-1 ♪', '♪ ELECTRIC SUNRISE DROP! ♪', '126 BPM · Electronic'],
        narrationScript:
          'Feel the tension rise—three, two, one—drop into Electric Sunrise with full festival synths and heavy sub bass!',
        voiceName: 'Fenrir',
        voiceStyle: 'High-energy concert MC',
        musicPreset: 'edm-drop',
        bpm: 126,
        palette: ['#1c061d', '#ec4899', '#38bdf8'],
      },
    ],
  },
  {
    id: 'apex-telemetry',
    name: 'Apex Tech & Engines',
    handle: '@apextelemetry',
    sourceUrl: 'https://studio.infinitereels.app/@apextelemetry',
    category: 'Tech & Engineering',
    featureHighlight: 'Animated cutaways · Engineering explanations · Electronic beat',
    avatarUrl: '/api/media/poster/apex-telemetry/apex-telemetry-short-0001',
    description:
      'Step-by-step mechanical and electronics visual breakdowns showing how engines, electric motors, jet turbines, wings, and processors actually run.',
    totalAvailableCount: 530,
    locations: ['Dynamo Lab', 'Wind Tunnel', 'Silicon Fab', 'Pit Garage'],
    episodes: [
      {
        topic: 'How a 4-Stroke Engine Fires',
        subtitle: 'Intake, Compression, Power Spark & Exhaust Cycle',
        visualMode: 'tech-four-stroke',
        scenes: ['1. Intake & Squeeze', '2. Spark Ignition!', '3. Exhaust Spin'],
        keyFacts: ['Suck · Squeeze', 'Bang · Blow', 'Turns Crankshaft'],
        narrationScript:
          'How does a car engine make power? Four strokes: intake pulls fuel in, compression squeezes it tight, a spark ignites the power blast, and exhaust clears the cylinder!',
        voiceName: 'Fenrir',
        voiceStyle: 'Sharp, clear engineering host',
        musicPreset: 'tech-pulse',
        bpm: 112,
        palette: ['#12141a', '#f97316', '#38bdf8'],
      },
      {
        topic: 'How Electric Motors Spin',
        subtitle: 'Rotating magnetic fields chasing permanent magnets',
        visualMode: 'tech-electric-motor',
        scenes: ['1. Stator Coils', '2. Magnetic Push', '3. Instant Torque'],
        keyFacts: ['Copper Coils Flip', 'N/S Poles Repel', '95% Efficiency'],
        narrationScript:
          'How do electric motors spin silently? Copper coils switch magnetic poles hundreds of times a second, constantly pushing and pulling the rotor in a smooth circle!',
        voiceName: 'Charon',
        voiceStyle: 'Crisp technology explainer',
        musicPreset: 'tech-pulse',
        bpm: 116,
        palette: ['#091524', '#22d3ee', '#818cf8'],
      },
      {
        topic: 'How Airplane Wings Lift',
        subtitle: 'Airflow deflection and pressure difference over an airfoil',
        visualMode: 'tech-airplane-lift',
        scenes: ['1. Curved Airfoil', '2. Low Pressure Top', '3. Upward Lift!'],
        keyFacts: ['Fast Air Over Top', 'Downwash Push', 'Lifts 400+ Tons'],
        narrationScript:
          'How does a heavy jet stay in the sky? Curved wings speed air over the top while deflecting air downward—creating lower pressure above and powerful upward lift!',
        voiceName: 'Kore',
        voiceStyle: 'Engaging aerospace educator',
        musicPreset: 'tech-pulse',
        bpm: 110,
        palette: ['#0a192f', '#38bdf8', '#facc15'],
      },
      {
        topic: 'How Jet Turbines Work',
        subtitle: 'Suck, squeeze, burn, and high-velocity exhaust thrust',
        visualMode: 'tech-jet-turbine',
        scenes: ['1. Fan Compressor', '2. Fuel Combustor', '3. Supersonic Thrust'],
        keyFacts: ['Blades Squeeze Air', 'Continuous Flame', 'Newton Action-Reaction'],
        narrationScript:
          'Inside a jet engine, spinning blades compress incoming air thirty times tighter, mix it with fuel in a roaring burner, and blast hot exhaust backward for thrust!',
        voiceName: 'Fenrir',
        voiceStyle: 'Dynamic engineering presenter',
        musicPreset: 'tech-pulse',
        bpm: 120,
        palette: ['#18101c', '#fb7185', '#fbbf24'],
      },
      {
        topic: 'How Microchips Count',
        subtitle: 'Billions of microscopic transistor switches flipping 1s and 0s',
        visualMode: 'tech-binary-chip',
        scenes: ['1. Logic Gates', '2. Binary 1 & 0', '3. Billion Ops/Sec'],
        keyFacts: ['Voltage = 1, Off = 0', 'AND / OR / XOR', 'Nanometer Silicon'],
        narrationScript:
          'How does a silicon chip think? Inside your phone, billions of microscopic switches flip between one and zero, combining simple logic gates into apps, video, and music!',
        voiceName: 'Charon',
        voiceStyle: 'Modern computer science teacher',
        musicPreset: 'tech-pulse',
        bpm: 118,
        palette: ['#071917', '#34d399', '#22d3ee'],
      },
      {
        topic: 'How EV Brakes Recharge',
        subtitle: 'Regenerative braking turning wheel motion back into battery energy',
        visualMode: 'tech-regen-brake',
        scenes: ['1. Braking Wheel', '2. Motor Reverses', '3. Battery Charges!'],
        keyFacts: ['Kinetic -> Electric', 'Slows Car Smoothly', 'Saves 25% Range'],
        narrationScript:
          'When an electric car slows down, its motor runs backward as a generator—resisting the wheels to brake smoothly while pumping energy straight back into the battery!',
        voiceName: 'Kore',
        voiceStyle: 'Clear automotive tech host',
        musicPreset: 'tech-pulse',
        bpm: 114,
        palette: ['#081c18', '#10b981', '#facc15'],
      },
    ],
  },
  {
    id: 'abyssal-frame',
    name: 'Wild Earth & Ocean Docs',
    handle: '@abyssalframe',
    sourceUrl: 'https://studio.infinitereels.app/@abyssalframe',
    category: 'Nature & Earth',
    featureHighlight: 'Animated wildlife scenes · Documentary voice · Ambient score',
    avatarUrl: '/api/media/poster/abyssal-frame/abyssal-frame-short-0001',
    description:
      'Mini nature documentaries exploring glowing ocean life, aurora skies, coral reefs, and alpine glaciers with documentary narration and atmospheric sound.',
    totalAvailableCount: 410,
    locations: ['Mariana Trench', 'Arctic Circle', 'Great Barrier Reef', 'Pacific Blue'],
    episodes: [
      {
        topic: 'Glowing Deep-Sea Jellyfish',
        subtitle: 'Bioluminescence 1,000 meters below sunlight',
        visualMode: 'nature-deep-jelly',
        scenes: ['1. Midnight Zone', '2. Neon Luciferase', '3. Living Light Show'],
        keyFacts: ['Zero Sunlight Zone', 'Chemical Blue Glow', 'Scares Deep Predators'],
        narrationScript:
          'One thousand meters below the waves, sunlight vanishes completely. Here, deep-sea jellyfish mix natural chemicals inside their bells to shine like living neon lanterns!',
        voiceName: 'Kore',
        voiceStyle: 'Calm, awe-inspired nature documentary narrator',
        musicPreset: 'ambient-ocean',
        bpm: 80,
        palette: ['#031124', '#22d3ee', '#a855f7'],
      },
      {
        topic: 'How Northern Lights Dance',
        subtitle: 'Solar wind particles colliding with Earths upper sky',
        visualMode: 'nature-alpine-aurora',
        scenes: ['1. Solar Storm Wind', '2. Magnetic Poles', '3. Emerald Sky Ribbon'],
        keyFacts: ['Charged Solar Ions', 'Hits Oxygen -> Green', '100 km Altitude'],
        narrationScript:
          'What paints the Northern Lights across winter skies? Charged particles streaming from the Sun collide with oxygen atoms high above Earth, glowing in shimmering emerald curtains!',
        voiceName: 'Charon',
        voiceStyle: 'Warm documentary storyteller',
        musicPreset: 'ambient-ocean',
        bpm: 82,
        palette: ['#04151f', '#34d399', '#818cf8'],
      },
      {
        topic: 'Coral Reefs: Ocean Cities',
        subtitle: 'Tiny polyps sheltering a quarter of all marine species',
        visualMode: 'nature-coral-reef',
        scenes: ['1. Coral Polyps', '2. Reef Fish Traffic', '3. Living Ecosystem'],
        keyFacts: ['25% Of Ocean Life', 'Algae Symbiosis', 'Protects Coastlines'],
        narrationScript:
          'Coral reefs cover less than one percent of the ocean floor, yet these bustling underwater cities shelter one quarter of every fish and sea creature on Earth!',
        voiceName: 'Kore',
        voiceStyle: 'Gentle marine documentary voice',
        musicPreset: 'ambient-ocean',
        bpm: 86,
        palette: ['#062238', '#fb7185', '#22d3ee'],
      },
      {
        topic: 'Songs of Humpback Whales',
        subtitle: 'Acoustic waves traveling hundreds of kilometers underwater',
        visualMode: 'nature-whale-migration',
        scenes: ['1. Deep Migration', '2. Sound Waves Travel', '3. Pod Harmony'],
        keyFacts: ['Sound 4x Faster In Water', 'Travels 100+ km', 'Unique Pod Melodies'],
        narrationScript:
          'Sound travels four times faster in water than in air. Humpback whales sing haunting melodies that echo for over a hundred kilometers across entire ocean basins!',
        voiceName: 'Charon',
        voiceStyle: 'Deep, poetic wildlife narrator',
        musicPreset: 'ambient-ocean',
        bpm: 78,
        palette: ['#03182b', '#60a5fa', '#38bdf8'],
      },
      {
        topic: 'Glaciers: Rivers of Ice',
        subtitle: 'Slowly carving valleys and storing freshwater reserves',
        visualMode: 'nature-glacier-melt',
        scenes: ['1. Compressed Snow', '2. Moving Ice Sheet', '3. Turquoise Lagoon'],
        keyFacts: ['69% Fresh Water', 'Carves U-Valleys', 'Reflects Sunlight'],
        narrationScript:
          'Glaciers look frozen in place, yet they flow like slow rivers of blue ice—carving mountain valleys and locking away nearly seventy percent of Earths fresh water!',
        voiceName: 'Kore',
        voiceStyle: 'Clear documentary host',
        musicPreset: 'ambient-ocean',
        bpm: 84,
        palette: ['#071c2c', '#7dd3fc', '#e0f2fe'],
      },
      {
        topic: 'Rainforest Canopy Secrets',
        subtitle: 'Cloud-catching trees generating their own daily mist',
        visualMode: 'nature-rainforest-canopy',
        scenes: ['1. Emergent Crown', '2. Tree Mist Clouds', '3. Jungle Biodiversity'],
        keyFacts: ['Trees Pump Water', 'Creates Own Clouds', '50% Land Species'],
        narrationScript:
          'Giant rainforest trees act like living water pumps—breathing so much mist into the sky that the jungle actually builds its own rain clouds every afternoon!',
        voiceName: 'Kore',
        voiceStyle: 'Lush nature film narrator',
        musicPreset: 'ambient-ocean',
        bpm: 88,
        palette: ['#042117', '#4ade80', '#facc15'],
      },
    ],
  },
  {
    id: 'charcoal-kitchen',
    name: 'Culinary & Street Culture',
    handle: '@charcoalkitchen',
    sourceUrl: 'https://studio.infinitereels.app/@charcoalkitchen',
    category: 'Food & Culture',
    featureHighlight: 'Step-by-step recipe scenes · Chef voice tips · Acoustic groove',
    avatarUrl: '/api/media/poster/charcoal-kitchen/charcoal-kitchen-short-0001',
    description:
      'High-heat cooking science, ramen reductions, crispy crusts, and night-market craft broken into clear visual cooking stages with chef commentary and music.',
    totalAvailableCount: 920,
    locations: ['Test Kitchen', 'Kyoto Alley', 'Sourdough Hearth', 'Midnight Grill'],
    episodes: [
      {
        topic: 'Maillard Sizzle Science',
        subtitle: 'Why 160°C cast iron creates deep roasted flavor',
        visualMode: 'food-iron-sear',
        scenes: ['1. Pre-Heat Pan', '2. 160°C Maillard Sear', '3. Herb Butter Baste'],
        keyFacts: ['Pat Dry First', 'Amino + Sugar = Flavor', 'Rest 5 Minutes'],
        narrationScript:
          'Why does searing taste so rich? At one hundred sixty degrees Celsius, amino acids and natural sugars brown together in the Maillard reaction, locking in savory flavor!',
        voiceName: 'Puck',
        voiceStyle: 'Enthusiastic culinary chef instructor',
        musicPreset: 'acoustic-kitchen',
        bpm: 102,
        palette: ['#1f0f08', '#fb923c', '#facc15'],
      },
      {
        topic: 'Midnight Ramen Broth',
        subtitle: 'Simmering aromatics, tare base, and springy noodles',
        visualMode: 'food-ramen-broth',
        scenes: ['1. Golden Broth Simmer', '2. Ladle Tare & Noodles', '3. Soft Egg Toppings'],
        keyFacts: ['6-Hour Simmer', 'Umami Kombu Tare', 'Serve Piping Hot'],
        narrationScript:
          'Every great bowl of ramen balances three layers: savory tare at the bottom, rich simmering broth in the middle, and springy noodles topped with sesame and scallions!',
        voiceName: 'Zephyr',
        voiceStyle: 'Warm food culture storyteller',
        musicPreset: 'acoustic-kitchen',
        bpm: 96,
        palette: ['#1c1108', '#fbbf24', '#fb7185'],
      },
      {
        topic: 'Rainy Night Market Wok',
        subtitle: 'Wok-hei flash toss over glowing charcoal embers',
        visualMode: 'food-tokyo-street',
        scenes: ['1. Neon Rain Street', '2. High-Flame Wok Toss', '3. Smoky Glaze Plate'],
        keyFacts: ['Flash High Heat', 'Constant Motion', 'Crisp Char Aroma'],
        narrationScript:
          'Step into the rainy night market! High-heat wok tossing caramelizes sauce droplets in mid-air, infusing crisp vegetables and noodles with unmistakable smoky wok aroma!',
        voiceName: 'Puck',
        voiceStyle: 'Vibrant street food host',
        musicPreset: 'acoustic-kitchen',
        bpm: 108,
        palette: ['#160c21', '#f43f5e', '#fbbf24'],
      },
      {
        topic: 'Artisan Bread Crust Rise',
        subtitle: 'Steam, yeast bubbles, and oven-spring expansion',
        visualMode: 'food-woodfire-bake',
        scenes: ['1. Fermentation Bubbles', '2. Steam Oven Spring', '3. Crackling Golden Loaf'],
        keyFacts: ['CO2 Pockets Expand', 'Steam Delays Crust', 'Crisp Blister Finish'],
        narrationScript:
          'Why does sourdough explode upward in a hot oven? Trapped yeast bubbles expand rapidly while early steam keeps the dough stretchy until a crisp golden crust sets!',
        voiceName: 'Kore',
        voiceStyle: 'Friendly artisan baker',
        musicPreset: 'acoustic-kitchen',
        bpm: 98,
        palette: ['#1f1309', '#f59e0b', '#fde68a'],
      },
      {
        topic: '9-Bar Espresso Extraction',
        subtitle: 'Pressurized hot water pulling velvety golden crema',
        visualMode: 'food-espresso-crema',
        scenes: ['1. Fine Grind Tamp', '2. 9-Bar Honey Pull', '3. Rich Crema Layer'],
        keyFacts: ['93°C Water Temp', '9 Bars Pressure', '28-Second Pull'],
        narrationScript:
          'Perfect espresso takes nine bars of water pressure pushing through finely ground coffee for twenty-eight seconds—emulsifying oils into sweet, tiger-striped golden crema!',
        voiceName: 'Zephyr',
        voiceStyle: 'Smooth coffee bar host',
        musicPreset: 'chillhop-song',
        bpm: 88,
        palette: ['#170e09', '#d97706', '#fde047'],
      },
      {
        topic: 'Ceremonial Matcha Whisk',
        subtitle: 'Whipping bamboo chasen froth for smooth umami foam',
        visualMode: 'food-matcha-whisk',
        scenes: ['1. Sift Jade Powder', '2. M-Stroke Bamboo Whisk', '3. Velvet Microfoam'],
        keyFacts: ['80°C Water Only', 'Fast Wrist Motion', 'Rich Emerald Crema'],
        narrationScript:
          'Sift vibrant green matcha into warm eighty-degree water, then whisk rapidly in crisp M-strokes with a bamboo chasen until silky emerald microfoam blankets the cup!',
        voiceName: 'Kore',
        voiceStyle: 'Calm culinary artisan',
        musicPreset: 'acoustic-kitchen',
        bpm: 92,
        palette: ['#081c10', '#4ade80', '#bef264'],
      },
    ],
  },
];

// Map legacy channel IDs smoothly onto our new categorized Studio channels so existing bookmarks never 404
const LEGACY_CHANNEL_ALIAS: Record<string, string> = {
  'tokyo-drift-lens': 'charcoal-kitchen',
  'alpine-flight-lab': 'abyssal-frame',
  'modular-voltage': 'pulsewave-music',
};

export function resolveStudioSeed(channelId: string): StudioChannelSeed | undefined {
  const canonicalId = LEGACY_CHANNEL_ALIAS[channelId] || channelId;
  return STUDIO_CHANNELS.find((c) => c.id === canonicalId);
}

export function getEpisodeScript(seed: StudioChannelSeed, variant: number): StudioEpisodeScript {
  const idx = ((variant % seed.episodes.length) + seed.episodes.length) % seed.episodes.length;
  return seed.episodes[idx];
}

export function toChannelModel(
  seed: StudioChannelSeed
): Omit<Channel, 'addedAt' | 'updatedAt' | 'selectedQuantity' | 'selectedQuality'> {
  return {
    id: seed.id,
    name: seed.name,
    handle: seed.handle,
    sourceUrl: seed.sourceUrl,
    sourceType: 'studio',
    category: seed.category,
    featureHighlight: seed.featureHighlight,
    avatarUrl: seed.avatarUrl,
    bannerUrl: seed.avatarUrl,
    description: seed.description,
    totalAvailableCount: seed.totalAvailableCount,
    supportsTranscoding: true,
    availableQualities: ['144p', '240p', '360p', '480p', 'original'],
  };
}

export function getStudioShortsPage(
  channelId: string,
  page: number,
  limit: number
): { videos: ShortVideo[]; total: number; hasMore: boolean } {
  const seed = resolveStudioSeed(channelId);
  if (!seed) {
    return { videos: [], total: 0, hasMore: false };
  }

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(100, Math.max(1, limit));
  const startIndex = (safePage - 1) * safeLimit;
  const endIndex = Math.min(seed.totalAvailableCount, startIndex + safeLimit);
  const videos: ShortVideo[] = [];

  for (let i = startIndex; i < endIndex; i++) {
    const ep = seed.episodes[i % seed.episodes.length];
    const location = seed.locations[(i * 3) % seed.locations.length];
    const episodeNum = i + 1;
    const videoId = `${channelId}-short-${String(episodeNum).padStart(4, '0')}`;
    const baseTime = 1765000000000 - i * 3600_000 * 6;
    const posterUrl = `/api/media/poster/${channelId}/${videoId}`;

    const sizeFactor = 0.86 + (i % 5) * 0.03;
    const estimatedSizeMb: Record<VideoQuality, number> = {
      '144p': Number((QUALITY_SIZE_MULTIPLIER['144p'] * sizeFactor).toFixed(2)),
      '240p': Number((QUALITY_SIZE_MULTIPLIER['240p'] * sizeFactor).toFixed(2)),
      '360p': Number((QUALITY_SIZE_MULTIPLIER['360p'] * sizeFactor).toFixed(2)),
      '480p': Number((QUALITY_SIZE_MULTIPLIER['480p'] * sizeFactor).toFixed(2)),
      original: Number((QUALITY_SIZE_MULTIPLIER['original'] * sizeFactor).toFixed(2)),
    };

    videos.push({
      id: videoId,
      channelId,
      channelName: seed.name,
      channelHandle: seed.handle,
      channelAvatarUrl: seed.avatarUrl,
      category: seed.category,
      indexInChannel: i,
      title: `${ep.topic}${episodeNum > seed.episodes.length ? ` · Ep ${episodeNum}` : ''}`,
      description: `${ep.subtitle} — ${location} (${seed.category}). Multi-scene animated reel with voiceover & soundtrack.`,
      durationSec: 12,
      thumbnailUrl: posterUrl,
      streamUrl: `/api/media/video/${channelId}/${videoId}?quality=360p`,
      downloadUrls: {
        '144p': `/api/media/video/${channelId}/${videoId}?quality=144p`,
        '240p': `/api/media/video/${channelId}/${videoId}?quality=240p`,
        '360p': `/api/media/video/${channelId}/${videoId}?quality=360p`,
        '480p': `/api/media/video/${channelId}/${videoId}?quality=480p`,
        original: `/api/media/video/${channelId}/${videoId}?quality=original`,
      },
      availableQualities: ['144p', '240p', '360p', '480p', 'original'],
      estimatedSizeMb,
      createdAt: baseTime,
      likesCount: 420 + ((i * 73) % 9400),
      commentsCount: 14 + ((i * 19) % 320),
      sourceType: 'studio',
      supportsQualityTranscode: true,
    });
  }

  return {
    videos,
    total: seed.totalAvailableCount,
    hasMore: endIndex < seed.totalAvailableCount,
  };
}
