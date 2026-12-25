import type { AboutModule } from './types';

export const abrasive: AboutModule = {
  surface_traverse: [
    "A flat surface is ground by the circumference of a wheel; the table moves to and fro.",
    "The wheel turns at 25 to 35 m/s or more and takes only hundredths of a millimetre per pass. After each stroke the table moves sideways, until the whole width is ground.",
    "Flat, smooth and accurate surfaces on hardened steel: tools, gauges and machine guides.",
    "It removes little material and needs much energy per volume. Heat can burn the surface or cause cracks, so coolant is important.",
  ],
  surface_plunge: [
    "The wheel is fed straight down and grinds a groove as wide as itself.",
    "The table moves to and fro without moving sideways. The profile of the wheel is copied into the work.",
    "Slots, keyways and profiles in hardened parts.",
    "The full width of the wheel works, so force and heat are high. The wheel must be dressed often to keep its profile.",
  ],
  blanchard: [
    "The flat end of a wheel grinds parts that lie on a rotating table.",
    "The wheel turns around a vertical axis. The large contact area removes material quickly, and a crossed pattern remains on the surface.",
    "Fast grinding of plates, rings and castings, often many small parts together on a magnetic table.",
    "The large contact produces much heat. Surface and accuracy are not as good as with a horizontal spindle.",
  ],
  cyl_external: [
    "The outside of a round part is ground while the part turns between centres.",
    "Wheel and part turn against each other at the contact, the part much more slowly. The part moves along the wheel, or a wide wheel is fed straight in.",
    "Bearing seats, spindles, crankshafts and rolls.",
    "Thin parts bend under the force. The centre holes must be good, because every error is copied into the roundness.",
  ],
  cyl_internal: [
    "A small wheel grinds the inside of a hole.",
    "The part turns, and the wheel turns much faster inside it and moves to and fro. The wheel must be smaller than the hole, so it needs a very high speed.",
    "Bearing rings, cylinders and hardened bushings.",
    "The thin spindle bends, the small wheel wears quickly, and chips and heat are hard to remove.",
  ],
  centerless: [
    "Round parts are ground without clamping, lying between two wheels on a blade.",
    "The large wheel grinds. The smaller regulating wheel turns slowly, holds the part and controls its speed. If it is slightly tilted, it also moves the part along.",
    "Pins, rollers, needles, valve stems and long bars in large series.",
    "The set-up takes time. Parts with flats or keyways do not run properly, and a wrong height of the blade makes them slightly triangular.",
  ],
  creep_feed: [
    "The full depth is ground in one slow pass instead of many quick ones.",
    "The wheel cuts several millimetres deep while the table creeps forward. A soft, open wheel and much coolant are used, and the wheel is often dressed all the time.",
    "Profiles in turbine blades, drill flutes and slots in hard materials.",
    "It needs a very stiff machine with high power. The long contact can burn the surface if the coolant fails.",
  ],
  wheel_code: [
    "The marking on a grinding wheel tells what it consists of.",
    "The code gives, in this order, the abrasive, the grain size, the grade (how firmly the grains are held), the structure (how close they are) and the bond.",
    "Choosing a wheel: soft grades for hard work, so that dull grains fall out; coarse grains for fast removal, fine ones for good surfaces.",
    "The code does not contain the permitted speed, which is printed separately and must never be exceeded. The fine details differ between makers.",
  ],
};

export const abrasivex: AboutModule = {
  dressing: [
    "A diamond makes a used grinding wheel sharp and round again.",
    "Truing gives the wheel its exact shape. Dressing breaks or removes dull grains and clogged chips, so that new sharp edges appear. The diamond moves slowly across the turning wheel.",
    "Before precise work and whenever a wheel burns, chatters or becomes smooth.",
    "It uses up the wheel and stops production. How fine it is done also decides the roughness of the ground part.",
  ],
  thread_grinding: [
    "A thread is ground with a wheel that has the profile of the thread.",
    "The part turns and moves one pitch per turn along the wheel. A wheel with several ridges can also be plunged in and finish the thread in little more than one turn.",
    "Lead screws, taps, thread gauges and other hardened, exact threads.",
    "Slow and expensive. The wheel must be dressed exactly, because its shape is copied.",
  ],
  coated_abrasive: [
    "Grains are glued to paper or cloth, as in sandpaper and grinding belts.",
    "The grains stand upright on the backing, with sharp points outward, and much space remains for the chips. A belt runs over rollers and is pressed onto the work.",
    "Deburring, smoothing welds, sheet, wood and curved parts.",
    "The grains cannot be sharpened, so the belt is thrown away when it is dull. The accuracy is lower than with a wheel.",
  ],
  honing: [
    "Abrasive stones finish the inside of a hole.",
    "The stones sit on a tool that turns and moves up and down at the same time, and are pressed outward. Crossed scratches remain, which hold oil.",
    "Engine cylinders, hydraulic cylinders and gun barrels.",
    "It improves roundness, size and surface, but not the position of the hole. Only a few hundredths of a millimetre are removed.",
  ],
  superfinishing: [
    "A fine stone vibrates with low pressure over a turning part and makes it extremely smooth.",
    "The short, fast movement cuts off only the peaks. When the surface is smooth enough, the oil film carries the stone and the process stops by itself.",
    "Bearing races, crankshaft journals and piston rods.",
    "It hardly changes size or form, so the part must be accurate before.",
  ],
  lapping: [
    "Loose abrasive grains between a plate and the part make it very flat and smooth.",
    "A paste or slurry lies on a soft lap plate. The parts move over it in changing directions, and the grains roll and slide and remove tiny amounts.",
    "Gauge blocks, valve seats, seals, lenses and wafers.",
    "Slow and dirty, and it removes only micrometres. The plate must itself remain flat, and the parts need careful cleaning.",
  ],
  cmp: [
    "Chemistry and gentle polishing together make a wafer perfectly flat.",
    "A slurry softens the topmost film of the surface. A turning pad wipes the softened high spots away, while the low spots remain almost untouched.",
    "Flattening the layers of computer chips between the lithography steps.",
    "Expensive and sensitive. Wide soft areas are hollowed out slightly, and all slurry must be washed off.",
  ],
  magnetic_polishing: [
    "A magnetic field holds fine abrasive against ceramic balls or rollers with a very small force.",
    "The abrasive floats in a magnetic liquid. The field pushes it upward against the parts, while a drive ring turns them.",
    "Ceramic balls and rollers for fast bearings.",
    "The small force avoids cracks but removes little material. Special liquids and magnets are needed.",
  ],
  electropolishing: [
    "Metal is dissolved from the surface by electric current, first at the peaks.",
    "The part is the positive pole in an acid bath. The current is denser at tips and burrs, so they dissolve faster and the surface becomes smooth and bright.",
    "Stents, surgical tools, food and vacuum equipment of stainless steel.",
    "It does not correct deep scratches or the form. Acid baths need care and disposal, and edges are rounded.",
  ],
};

export const nontrad: AboutModule = {
  edm: [
    "Sparks between a shaped electrode and the work melt tiny craters, until the electrode shape is sunk into the metal.",
    "Both lie in an insulating liquid with a gap of some hundredths of a millimetre. Every spark melts and evaporates a little metal, and the liquid flushes it away. There is no contact and no cutting force.",
    "Moulds, forging dies, and deep or sharp-cornered cavities in hardened steel and carbide.",
    "The work must conduct electricity. The process is slow, the electrode wears too, and a thin hard layer with fine cracks can remain.",
  ],
  wire_edm: [
    "A thin moving wire cuts through metal by sparks, like an electric cheese wire.",
    "The wire, about 0.1 to 0.3 mm thick, runs through the work and is always renewed. The control moves it along the contour, while water flushes the gap.",
    "Punches and dies, extrusion dies, gears and prototypes of hardened steel.",
    "Only for conductive materials and shapes with straight cutting lines. An inner contour needs a start hole, and the speed is low.",
  ],
  ecm: [
    "Metal is dissolved by electric current in a salt solution; a tool with the opposite shape guides the current.",
    "The work is the positive pole. Electrolyte flows quickly through the small gap and carries the dissolved metal away. The amount removed follows Faraday's law, so it is proportional to the current.",
    "Turbine blades and deburring of parts in very hard alloys.",
    "The tool does not wear, and no heat or stress remains. But tool design is difficult, the machine must resist corrosion, and the sludge must be disposed of.",
  ],
  ecg: [
    "Grinding in which most of the metal is dissolved by current and only a little is cut.",
    "The conductive wheel is the negative pole. Its grains keep the gap open and wipe away the oxide film, while the electrolyte dissolves the metal.",
    "Carbide tools, needles, and thin or sensitive parts without burrs.",
    "Only for conductive materials. The equipment is more expensive than a normal grinder, and the electrolyte is corrosive.",
  ],
  cm: [
    "A chemical liquid etches the metal away wherever it is not covered.",
    "A mask protects the surfaces that should remain. In the bath all open areas are removed at the same rate, so time decides the depth. The etchant also works sideways under the mask.",
    "Thin pockets in aircraft skins, fine flat parts, circuit boards and decorative plates.",
    "Slow in depth, usually only some millimetres. The undercut limits fine details, and the used chemicals are dangerous waste.",
  ],
  wjm: [
    "A very thin, very fast jet of water cuts soft materials.",
    "A pump brings the water to several hundred MPa. A nozzle of about 0.1 to 0.4 mm turns this pressure into speed, up to about three times the speed of sound in air.",
    "Food, foam, paper, leather, textiles, plastics and insulation.",
    "No heat and no dust, but hard materials need abrasive in the jet. The jet widens with depth, and pump and nozzle need maintenance.",
  ],
  usm: [
    "A tool vibrates with ultrasound and hammers abrasive grains into a brittle material.",
    "The tool moves only some hundredths of a millimetre, about 20 000 times per second. Grains in a slurry between tool and work break out tiny particles, and the tool shape is copied.",
    "Holes and cavities in glass, ceramics, carbide and semiconductors.",
    "Slow and suited only to hard, brittle materials. The tool wears, and deep holes are difficult to flush.",
  ],
  lbm: [
    "A focused laser beam melts and evaporates the material.",
    "Lenses bundle the light to a tiny spot. A gas jet blows the melt out of the cut. The beam does not wear and presses on nothing.",
    "Cutting sheet metal, fine holes in turbine blades, engraving and stents.",
    "Thick plates and shiny metals such as copper are difficult. The edge gets a heat-affected zone, and the energy consumption is high.",
  ],
  ebm: [
    "Fast electrons hit the work in a vacuum and melt or evaporate it.",
    "A high voltage accelerates the electrons, and magnetic lenses focus them. When they are stopped, their energy becomes heat at a very small spot.",
    "Many tiny holes, very fine cuts and deep narrow welds.",
    "The work must fit into the vacuum chamber, pumping takes time, and X-rays require shielding.",
  ],
  awjm: [
    "Sand in the water jet lets it cut nearly every material, also steel and stone.",
    "The fast water draws abrasive grains, usually garnet, into a mixing tube and accelerates them. The grains erode the material.",
    "Thick metal plates, titanium, glass, stone and composites, without heat.",
    "Slower than laser on thin sheet. The cut is slightly tapered and rougher at the bottom, the mixing tube wears, and abrasive costs money.",
  ],
  ajm: [
    "A jet of dry gas with fine abrasive powder removes small amounts of material.",
    "Compressed air or another gas carries the grains through a small nozzle. On brittle materials the grains break out tiny chips.",
    "Deburring, cleaning, etching glass, and cutting thin brittle parts.",
    "The removal rate is low, soft materials catch the grains, the edges become slanted, and the dust must be extracted.",
  ],
};
