import type { AboutModule } from './types';

export const tensile: AboutModule = {
  tensile: [
    "The basic test for the strength and ductility of a metal: a standard specimen is pulled until it breaks.",
    "The machine stretches the specimen slowly and records load and elongation. The metal first deforms elastically, then yields and hardens evenly along the gauge length. At the maximum load a neck forms, and the specimen breaks there with a cup-and-cone fracture.",
    "Yield strength, tensile strength, elongation and reduction of area for data sheets and quality control; K and n of the flow curve for forming calculations.",
    "Uniform strain ends at necking, so the flow curve is only measured directly up to that point. Forging and extrusion reach much larger strains.",
  ],
  point: [
    "The evaluation of one single reading of a tension test: a load, a length, or both.",
    "Load and original area give the engineering stress, load and current area the true stress. The change of length gives engineering and true strain. The elastic part of the strain, stress divided by E, comes back when the load is removed.",
    "Finding the state of a specimen at one moment, or its length after unloading.",
    "The conversion between area and length assumes constant volume and even deformation. It is not valid once a neck has formed.",
  ],
  fit2: [
    "The flow curve Y_f = K·εⁿ found from only two load–length readings.",
    "Each reading is converted into true stress and true strain. On logarithmic scales the flow curve is a straight line: its slope is the strain-hardening exponent n, and its value at ε = 1 is the strength coefficient K.",
    "A quick estimate of K and n when no complete test record is available.",
    "Two points always give a perfect line, so an error of measurement cannot be seen. Both readings must lie in the plastic range before necking.",
  ],
  fit_ls: [
    "The flow curve Y_f = K·εⁿ found from true stress–strain points, by least squares if there are more than two.",
    "The logarithms of stress and strain are plotted and the best straight line is laid through them. Its slope is n, its intercept gives K.",
    "Material data for the calculation of forming forces; comparing the hardening of different metals.",
    "The points must be true values, not engineering values, and must come from uniform plastic deformation. A power law fits many metals well, but not all.",
  ],
  raw: [
    "The complete evaluation of a recorded tension test, from the table of loads and lengths to the material properties.",
    "The slope of the elastic part gives E, the 0.2 % offset line the yield strength and the highest load the tensile strength. The plastic points give K and n; the broken specimen gives elongation and reduction of area.",
    "Laboratory work and incoming inspection of material.",
    "The result is only as good as the readings. Few points near yielding make E and the offset yield strength uncertain.",
  ],
  compression: [
    "A short cylinder is pressed between two flat plates, a process also called upsetting.",
    "The cylinder becomes shorter and wider at constant volume, so the load keeps rising. Friction holds the end faces back while the middle spreads freely: the side bulges into a barrel.",
    "Flow curves at the large strains of forging, and tests of brittle materials such as cast iron, concrete and ceramics.",
    "No neck forms, but friction makes the deformation uneven and raises the load. Lubrication and a moderate height keep the error small; a slender specimen buckles.",
  ],
  torsion: [
    "A thin-walled tube is twisted to measure the behaviour of a material in shear.",
    "The torque produces an almost even shear stress in the wall, and the angle of twist gives the shear strain. In the elastic range their ratio is the shear modulus G.",
    "Shear strength and shear modulus, and flow curves at very large strains, because neither a neck nor friction disturbs the test.",
    "The wall must be thin for the stress to be even, but not so thin that it buckles. In a solid bar the stress changes from the centre to the surface.",
  ],
  hardness: [
    "A hardness test with a hard ball that is pressed into the surface.",
    "A ball, usually 10 mm in diameter, is loaded for some seconds. The diameter of the impression is measured, and the load divided by the curved area of the impression gives the Brinell number HB.",
    "Castings, forgings and other metals with a coarse structure, because the large impression averages over many grains. For steels the tensile strength can be estimated from HB.",
    "The impression is too large for thin or finished parts. Very hard metals flatten the ball, so the test ends at about 500 HB with a steel ball and higher with a carbide ball.",
  ],
  vickers_rockwell: [
    "Two hardness tests with a diamond: Vickers with a pyramid, Rockwell C with a cone.",
    "In the Vickers test the diagonals of the square impression are measured under a microscope. In the Rockwell test the machine measures the depth between a small first load and the full load and shows the number directly.",
    "Vickers for all hardnesses, thin layers and small areas; Rockwell C for quick checks of hardened steel in production.",
    "Vickers needs a polished surface and careful measuring. Rockwell C is not suitable for soft metals, and numbers of different scales can only be compared with conversion tables.",
  ],
  fatigue: [
    "Fatigue is failure under a load that is repeated many times, although each single load is far below the tensile strength.",
    "A rotating bar is bent, so its surface changes between tension and compression in every turn. A small crack starts at the surface, grows with each cycle and leaves beach marks until the rest breaks suddenly. Many tests at different stresses give the S–N curve.",
    "Shafts, springs, gears, aircraft and all other parts with changing loads.",
    "The results scatter, so many specimens are needed. Steels usually have an endurance limit, aluminium does not. Rough surfaces, notches and corrosion shorten the life considerably.",
  ],
  creep: [
    "Creep is the slow, continuing deformation of a hot material under a constant load.",
    "The specimen hangs under a constant load in a furnace. The strain rate falls at first (stage I), stays constant for a long time (stage II) and grows until rupture (stage III).",
    "Choosing materials for turbine blades, boilers, steam pipes and other hot parts.",
    "The tests take hundreds or thousands of hours. For metals creep usually becomes important above roughly 0.4 of the absolute melting temperature; higher stress or temperature shortens the life strongly.",
  ],
  rate: [
    "The strain-rate sensitivity m shows how much stronger a metal becomes when it is deformed faster: σ = C·ε̇ᵐ.",
    "The same material is tested at two strain rates and compared at the same strain and temperature. The ratio of the stresses and the ratio of the rates give m.",
    "Forces in hot forging, rolling and extrusion, where the speed matters more than the strain; finding superplastic materials, which have a high m.",
    "At room temperature m is close to zero for most metals. The values hold only for the temperature and the range of rates that were tested.",
  ],
};
