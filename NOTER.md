# Crab Park: noter

Ski- og snowboardspil i Three.js og Jolt, inspireret af Jibbers. Ingen animationsklip, ingen trick-knapper, ingen nøgler eller betalte tjenester.

## Spil

Åbn `dist/index.html` i Chrome. Det er hele spillet i én fil på ca. 5 MB, og den kan sendes til andre.

| | PS4-controller | Tastatur |
|---|---|---|
| Læn og sving. I luften: vælg og tweak dit grab | Venstre pind | A D W S |
| Butter og press: vægten frem på snuderne eller tilbage på halerne | Venstre pind frem / tilbage | W / S |
| Drej rundt på enden i en butter | Højre pind: vrid og kast, eller venstre pind til siden | Piletaster, A D |
| Overkroppen: vrid op og kast | Højre pind | Piletaster |
| I luften: tuck (flips hurtigere) / stræk dig ud (spins hurtigere) | Venstre pind ned + højre pind op / venstre pind op + højre pind ned | S + pil op / W + pil ned |
| Venstre / højre hånd | L2 / R2 | Q / E |
| Saml benene, slip for at poppe | L1 eller ✕ | Mellemrum |
| Brems | ○ eller R1 | Shift |
| Prøv igen | △ | R |
| Sæt mærke / hop til mærke | ↓ / ↑ | M / B |
| Skru på farten fra mærket | Hold ↓, tryk ← → | Hold M, tryk ← → |
| Kort: vælg, hvor du starter | Touchpad | Tab |
| Næste / forrige startsted på linjen | ← → | 1-9 |
| Kamera / ski og bræt | R3 / L3 | C / G |
| Skift look | I menuen | F |
| Replay / menu | Share / Options | T / Esc |

Musen bruges kun i menuerne. PS5- og Xbox-controllere virker også, og menuen viser navnene på den, man har i hånden.

### På telefonen

Hold den på tværs. Alt på skærmen er tommelfingre:

| | Finger |
|---|---|
| Læn og sving, vælg og tweak dit grab | Venstre tommel, hvor som helst på venstre halvdel |
| Overkroppen: vrid op og kast | Højre tommel: træk til siden før kanten, og svirp til den modsatte side |
| Venstre / højre hånd | Hold en luffe i luften |
| Saml benene, slip for at poppe / brems | POP / BRAKE |
| Prøv igen | Tryk på skærmen efter et styrt, eller pilen øverst |

På Android går spillet selv i fuld skærm. En iPhone giver ikke sider lov til det, så dér lægges spillet på hjemmeskærmen (Del, Føj til hjemmeskærm) og åbnes derfra. En controller virker også på telefonen, og så forsvinder knapperne fra skærmen.

Et trick: hold højre pind til siden på vej mod hoppet, og før den over til den modsatte side lige før kanten. Til siden giver spin. Frem og så tilbage giver backflip, og tilbage og så frem giver frontflip. Skråt giver cork. Et lille kast giver et lille trick.

En butter: hold venstre pind frem på flad sne. Kroppen læner sig ud over snuderne, skiene bøjer, og halerne slipper sneen (nose butter). Tilbage giver tail butter. Trykket følger pinden, så en halv pind løfter omkring halvt så meget. Vrid op med højre pind imens, og kast: et lille kast drejer 180 på enden, og et stort drejer 360. Holdes venstre pind skråt, omkring halvt til siden, drejer han roligt rundt, så længe den holdes. Holdes trykket ud over kanten på et hop, sendes tricket fra snuden eller halen. Slippes det på vej op ad hoppet, holder skien spændingen til kanten og popper dér. På et rail giver det samme nose press og tail press. Baglæns trykker pind frem på den ende, der peger i fartretningen, og navnet følger skien.

Tuck og strakt: før pindene lodret hver sin vej i luften. Venstre ned og højre op er en tuck: knæene kommer op til brystet, og et flip går hurtigere. Venstre op og højre ned strækker ham ud med armene ind til kroppen, og et spin går hurtigere. Det følger pindene, så halvt udslag folder halvt. Slip igen, når resten passer. Han strækker selv benene ned lige før sneen, men holder man en tuck for længe, ruller han over.

Et grab: hold L2 eller R2 i luften. Venstre pind vælger grebet i det øjeblik, man trykker, og trækker det ud (tweaker), når hånden sidder. Hånden slipper selv i tide til landingen.

Al tekst til spilleren er på engelsk. Kommentarer og noter er på dansk. Startstederne har derfor engelske navne: `The Wall`, `Halfpipe` og resten står i `bjerg.js`. I den lille park hedder de `Top`, `Rails`, `Knuckle`, `Wall`, `Medium tube`, `Large tube` og `Big Air`, og i den første `Top`, `Medium`, `Large`, `XXL`, `Rails`, `Carving` og `Powder`. Mærket hedder `Marker`. Det, man har gemt fra den danske udgave, får de nye navne i `main.js`, når spillet åbnes. Styrtkoder som `krop` og `numse` er interne, og `ui.js` viser dem på engelsk. I egne shadere virker både de engelske navne (`image`, `depth`, `rider`) og de gamle danske.

## Udvikling

- `npm start`: kør fra kildekoden på http://127.0.0.1:3400
- `npm run build`: lav `dist/index.html` igen
- Spillet kommer på nettet af sig selv: GitHub bygger `main` og lægger hele `dist` op (`.github/workflows/spil.yml`). Den byggede fil skal derfor aldrig med i git. `ikon.png` og `manifest.webmanifest` er til telefonens hjemmeskærm, og `LICENSES.txt` er licenserne for de pakker, der ligger inde i filen
- `npm test`: alle prøver, først fysikken i Node, så den færdige fil i Chrome (ca. 20 minutter)
- `npm run smoke`: den korte prøve i Chrome, som også kører, før noget lægges på nettet: starter den byggede fil, og kan man køre fra hvert startsted?
- `npm run format`: sætter koden pænt op med Prettier

## Sådan virker fysikken

- Akser: Y op, ned ad bakke er -Z (`s = -z`), højre er +X. I neutral stilling har alle kropsdele samme retning med front mod -Z.
- Fast skridt på 1/480 s. Styringen regner nye stillinger 120 gange i sekundet.
- Rytteren er 14 kropsdele i Jolt med muskelkraft i leddene: stivhed, dæmpning og et loft over kraften.
- Hver ski er 5 stykker med fjedrende led, så den bøjer. Støvlen er sin egen krop, så bindingen kan udløse.
- Sneen er en kraft pr. punkt langs kanterne: tryk, kantgreb, skrid, glid og pudder. Resten af kroppen rammer sneen gennem Jolt.
- **Under kraften er sneen og railene helt hårde** (`src/core/kerne.js`). En kraft alene giver efter, når det går stærkt nok, og så røg skiene igennem i de hårde landinger. Derfor har hvert stykke ski og hver støvle sit eget lille stykke rail og sin egen plade af sne, som flyttes med i hvert fysikskridt. Den hårde del begynder 1,5 cm inde i et rail (3 cm under skiens ender) og 5 cm nede i sneen, så han stadig glider blødt og skærer spor.
- Jolt fortæller ikke, hvor hårdt det hårde trykker. `#haardt` i `rider.js` regner det ud af tyngdepunktets opbremsning og giver det til styringen. Uden det troede balancen, at han næsten svævede midt i et nedslag, og en tredjedel af kastene ned på rørene gik galt.
- Den sne, kroppen falder på, er et net med en halv meter mellem punkterne. Langs kanter og vægge lå det op til 2 m fra den sne, man ser. Dér får hver blok på 2 m sit eget net med 13 cm imellem (`#byg` i `sim.js`). Nettet laves i fliser på 64 m, og de næste fliser nedad bygges på forhånd, lidt i hvert skridt (`#forud`). Skal en flise være der på én gang, tager det 30-80 ms, og så hakker billedet midt i en tur. Efter et styrt ligger kroppen også oven i den løse sne, ca. 20 cm nede, i stedet for at falde igennem den.
- **Fart til det næste hop** (`#fart` i `controller.js`, `kantfart` i `terrain.js`). For hvert hop regnes den fart ud, der lander ham 8 m forbi knækket (4 m på hoppene i den gamle park og på de to hop med et rør bag sig, for de er afstemt til en kortere landing). Kommer han for langsomt, bremser sneen og vinden mindre, til farten passer. Der er aldrig noget, der skubber: det meste, hjælpen kan, er at fjerne modstanden. Har han farten i forvejen, gør den ingenting, og bremser han, slipper den. Mindre gnidning til alle blev prøvet først og droppet: de langsomme nåede hoppene, men de hurtige fløj forbi landingen på muren og ned i det flade. Skyderen hedder `Speed help` under Physics.
- **Overkroppen koster ingen fart.** Balancehjælpen gav et skub, når han holdt højre pind nede eller oppe: 8-9 km/t mindre eller mere på 4 sekunder, og med pinden nede fra stilstand kom han slet ikke i gang. Nu er hjælpen et rent moment, så længe han er vredet op (`vredet` i `assist`, `tests/sim/vridfart.mjs`).
- Balancehjælpen er et ydre moment, som kun virker med belastet sne eller rail under skiene. I luften er alt indre kræfter, så rotationen er den, man tog med fra kanten.
- I luften bestemmer rytteren farten på rotationen med kroppen: samler sig for at dreje hurtigere, strækker sig for at bremse. Svinger armene, vipper resten af kroppen modsat. Sådan holdes et flip lige.
- Tuck og strakt (`src/core/fold.js`) bestemmer kun, hvor kroppen vil hen. Musklerne flytter den, impulsmomentet er det samme, og farten følger inertien. Prøven er `tests/sim/fold.mjs`. Var kroppen strakt i mindst halvdelen af luften, hedder et flip «Layout backflip». Det måles på afstanden fra fødder til bryst. Hjælpen, der ellers får omgangene til at gå op, viger, mens spilleren folder, og tager over igen fra der, hvor han er, når pindene slippes.
- Flip og spin har hver sin tuck og hver sin strakte krop. I et flip er han en kugle (inerti 5,4) eller lang med et let svaj (17,8). I et spin ville kuglen vælte ud af sin egen akse, for så er længdeaksen den midterste af de tre. Dér sidder han med knæ og albuer ude, så det bremser (5,0), og strakt er han helt rank med hænderne samlet foran maven (1,9).
- Mens han folder, er luftens hjælp til at rette aksen op slået fra, for den ændrer impulsmomentet. Derfor skal man slippe lidt før landingen, især i et skævt spin.
- Folden må ikke komme af de pinde, der stod sådan på sneen: nose butter og et backflip-kast er samme stilling som strakt. Derfor skal mindst én pind være ført derhen på ny i luften, eller stillingen skal være holdt 0,4 s efter kanten.
- Et greb er et rigtigt led mellem hånd og kant. Hånden skal nå skien, og den slipper, hvis der bliver trukket for hårdt.
- Hver grebsstilling findes ved beregning (`reach.js`): hånden når skien, kroppen er i balance om den akse, den roterer om, og den kan gøres mere samlet eller strakt. Sådan styrer han farten på rotationen uden at slippe. Alle ca. 1.000 stillinger findes i en baggrundstråd (`greb-traad.js`), så spillet ikke hakker, når hånden rækker ud (23 → 4 ms).
- Afsættet sigter efter hele halve omgange, som passer til tiden i luften. Kastets størrelse vælger, om det bliver 180, 360, 540 og så videre. Armene åbner for at bremse spinnet og trækkes ind for at nå rundt. Med hånden på skien drejer kroppen langsommere, og så kan armene ikke rette farten. Derfor tager han altid nok med fra kanten til et greb, og uden greb bremser de åbne arme (`tests/sim/lige.mjs`).
- I et spin er kroppen en snurretop. Han regner ud, hvor skævt han vil stå i landingen, og læner sig i vinden med mindst mulig kraft. Loftet er luftens tryk på kroppen, så det kan aldrig skabe rotation.
- Rank og løs, når han bare kører. I hårde sving, på rails og i landinger går han ned i knæene. Efter en klaret landing rejser han sig og står bare et øjeblik.
- Den løse stance (`LOES` i `controller.js`) er målt op efter et foto af en freestyle-skiløber: rund ryg, blikket nede, den ene fod foran og skuldrene en anden vej end hofterne. Han falder langsomt ind i den og slipper den, så snart der skal arbejdes. Hvert 8. sekund, og efter hvert sving, skifter han ben. `tests/sim/stance.mjs` måler den.
- Armene (`src/core/arme.js`) er lange og hænger fra skuldrene. De er beskrevet som en retning og en længde, aldrig som et punkt foran kroppen, for så bukker albuen, og det ligner en T-rex. Højre pind svinger dem begge rundt gennem en fjeder, den forreste først, og albuerne er løsere end skuldrene, så underarmen pisker med. De er kun spændte, når de arbejder. `tests/sim/arme.mjs` måler dem på de rigtige kroppe.
- I et sving lægger benene sig ned, mens overkroppen bliver hængende. Det kommer først, når han har ligget i svinget et halvt sekund. I hurtige skift følges kroppen ad.
- I den løse stance må balancehjælpen kun dreje og aldrig skubbe (`field(..., ren)`). Fødderne drejes ikke med, så før gav hjælpen kroppen et skub bagud på ca. 45 N, og han mistede 1,7 m/s på 6 sekunder. `tests/sim/glid.mjs` holder øje med det.
- Skiene er blødere end rigtige parkski (`bloed` i `rider.js`), så en fuld butter bøjer dem mindst 25 grader, og det kan ses fra spillets kamera. Udligningen for svingkraften i et butter-spin skal være en andel af lænet og aldrig et fast antal centimeter (`sving` i `butter.js`). Ellers rettes han helt op midt i en nose butter 360, skien slipper sin spænding, og han kastes bagover.
- På kant skal skien være så stiv som en almindelig ski (`kant` i `rider.js`). Sporet i sneen støtter den i hele længden, og det mangler modellen. Blød hele tiden bøjede den dobbelt så meget i et hårdt sving, drejede skarpere, end han læner sig, og han væltede i 9 af 32 sving. Stivheden vokser langsomt, mens svinget holdes (2 pr. sekund), og slipper med det samme. Vokser den hurtigt, skifter skien mellem hård og blød i takt med hurtige kantskift og pumper ham op, til han vælter. `haardesving.mjs` og `vrik.mjs` holder øje med hver sin side af det.
- Lysmasterne står 3 m uden for pistens kant (`#plant` i `terrain.js`). Kommer man ind fra puddersneen uden at styre, følger man kanten 1-2 m inde på pisten, og dér stod masterne før.
- Om natten tegnes scenen i 88 % af den normale størrelse (`NAT` i `game.js`). Lamper og nordlys er dyre, og ellers falder de tungeste billeder under 60 i sekundet i 2560x1440. Forskellen kan ikke ses på skærmbilleder i fuld størrelse.
- I et kast til backflip må tyngdepunktet højst sendes 19 cm bag støvlerne (`kickT` i `controller.js`). Længere tilbage vipper skiene op på halerne, trykket ligger bag tyngdepunktet, og så bremser skubbet flippet. Fuld pind gav derfor mindre rotation end et mellemkast: 23 mod 36 på XXL, og nu 37. En prøvespiller, der kun kaster med 0,45-0,65, ser det ikke, for mennesker kaster med pinden i bund.
- Skiens fjeder må ikke udløses for tidligt på en rampe. Den kaster ham væk fra sneen på et tiendedel sekund, og så svæver han hen over det sidste stykke og mister mere fart opad, end poppet gav. Derfor holdes et slip i det sidste halve sekund ud over kanten, så skien popper dér. Slipper han før, lægges skien roligt ned, og benene sætter af lige før kanten. Prøven `pop` i `butter.mjs` sammenligner med det samme hop uden butter, lige meget hvornår han slipper.
- Lige efter en butter må balancehjælpen heller ikke skubbe ham bagud. Det kostede 0,4 m/s på vej op ad hoppet og 0,15 s i luften. Derfor er den et rent moment helt til kanten (`ren` i `butter.js`). Alt, der tones ud efter en butter, skal følge trykket ned: et fast restpres i anklerne slap med et ryk 0,2 s før kanten.
- `src/core/tricks.js` måler og navngiver trick bagefter. Den styrer intet. En butter måles på højden af skiens to ender over sneen, og en kort eller svag en tæller ikke.
- En butter (`src/core/butter.js`) bestemmer kun, hvor kroppen vil hen, og hvor hårdt anklerne presser. Bøjningen og løftet kommer af vægten på skiens ende og af leddene i skien, så bløde ski bøjer mere, og `Skistivhed` virker. Under dobbelt tryk i overgangen på et hop læner han sig mindre, for så er vægten nok.
- På den bøjede ende har kanterne næsten intet greb. Ellers drejer skiene ind mod hinanden, og han vælter til siden. En butter begynder derfor først, når han er i lod, og aldrig før en landing er på plads.
- På snuden sidder støtten foran, og så er skien som et indkøbsvogns-hjul, der skubbes baglæns: den vil dreje skævt, og gnidningen trækker fødderne væk fra under kroppen. Derfor styrer han hele tiden ind under sig selv, som på en cykel (`yaw` i `butter.js`). Uden det vælter han langsomt til siden, så snart noget ikke er helt symmetrisk. Prøven `skub` i `butter.mjs` holder øje med det.
- I en butter er balancehjælpen et rent moment om kroppens eget tyngdepunkt. Ellers skubber den ham også fremad eller tilbage, og det gav op til 1 m/s gratis på snuden og kostede det samme på halen.
- På tværs af et rail flyttes skiene, så railet ligger under den ende, der presses, og kroppen bliver over railet.
- Skien tegnes som en glat kurve gennem de fem stykker (`src/render/bue.js`). Kurven er kun til øjet og føjer ingen bøjning til.
- Landingen bremses med jævn kraft hele vejen ned: `m·v²/2d` plus vægten. Benene strækkes ud mod sneen, også når spilleren holder knappen til samlede ben.
- En opbremsning er et skrid på tværs med blødt dæmpede ben. Er de stive, hopper skiene hen over sneen. Bremsen holder helt til stilstand, og når den slippes, drejer rytteren ned ad bakke og kører igen.
- Kroppen læner sig højst 25 grader længere ind, end sneen kan bære lige nu, og skifter kant med ca. 80 grader i sekundet. Går det hurtigere, mister skiene trykket i skiftet, og man vælter indad. Det er også hurtigt nok til tastaturet, som altid giver fuldt udslag.
- Ved lav fart vælger pinden en skrå retning ned ad bakken, højst 35 grader. Ellers ville man snurre rundt på stedet med svingtasten holdt nede.
- Et hop midt i et sving venter, til kroppen er rettet op. Hop på flad mark tager ingen rotation med op.
- Slipper man pinden, holdes kursen. En flad ski søger selv mod faldlinjen, når den næsten peger den vej.

## Rails

Spilleren bestemmer selv, om han vil op på et rail, hvordan skiene står på det, og hvornår han går af. Al hjælp ligger i `src/core/railhjaelp.js`, og `controller.js` kalder den bare.

- **Sigte.** Hjælpen gælder kun, når han er højst ca. 0,4 m fra midten og kører højst ca. 4 grader skævt. Fra rampens begyndelse holder den ham lige, og først de sidste 8 m fører den ham ind på midten ad den lige vej, med højst 0,12 g.
- **Venstre pind vinder.** Fra 0,15 er hjælpen helt væk, og den fart til siden, den har givet ham, får han tilbage. Så virker pinden, som om der ikke var noget rail.
- **Forbi.** Med pinden i ro holder han sin egen linje, så længe han er ud for et rail (3 m til hver side). Skubber siden af rampen ham udad, er det hans nye linje. Linjen mod næste hop (`#linje`) må føre ham væk fra et rail, men aldrig ind mod det. Uden det driver han op til en halv meter til en tilfældig side, for den løse stil slingrer lidt.
- **Siden af snerampen** er stejl og kun ca. en meter bred. Før stillede han sig vinkelret på den og væltede, når han ramte den flade sne. Nu holder han kroppen i lod, og hvert ben finder sin egen snehøjde, så begge ski kan bære.
- **Vinklen** er den, han lander med. Højre pind drejer skiene trinløst: halv pind er halvt på tværs, fuld pind er helt på tværs. De bliver stående, når pinden slippes. Et kast, der ikke er nået rundt, bliver et slide den vej, også på en boks. Et kort svæv over et knæk tæller ikke som en ny landing.
- **Overkroppen** drejer modsat skiene. Kigger brystet allerede ned ad railet, som i en 270 ind, er det forlæns. Ellers vrider han sig den forkerte vej og skubber skiene med.
- **Fødderne** samles, til skiene er næsten på tværs. Ellers får han et tyndt rør mellem benene.
- **Af.** Venstre pind til siden: han lægger vægten over og letter så selv på skiene. Kun at glide duer ikke, for den bagerste ski bliver hængende og vælter ham. L1/X popper af når som helst, også mens han er let et øjeblik. Hoppet tager ingen rulning med op, og railet slipper en del af sit greb på tværs imens.
- **Enden.** Holder han højre pind, sætter han af 0,3 s før enden og snurrer videre, 270 grader, hvis luften er lang nok, og ellers 90. Ellers retter han skiene ud i ét roligt træk.
- **Låsen på midten** er 1000 N/m og højst 200 N på skiene (før 3800 og 900) og 90 N på kroppen (før 380).
- **Ned på et rør fra et hop:** kast går op i kvarte omgange og regner med luft til rørets top, ikke til sneen. Koden spørger, hvor han lander, og afhænger ikke af rørets længde eller af afstanden fra hoppet.
- **Lige ud i et kast** (`#ligeUd` i `controller.js`). Et kast trækker ham til siden med op til 0,24 g i det sidste øjeblik på sneen. Det gav op til 0,7 m i landingen, og røret er 0,25 m til hver side. Ligger der et rør bag hoppet, holder han skiene lige de sidste 6 m og sætter fra med fødderne mod trækket. Nu lander han i snit 0,08 m fra midten og højst 0,25. Venstre pind slår det fra. Skiene har fat i sneen, så det er deres retning, der skal styres. Et skub til kroppen alene gjorde ingen forskel.
- **Rails er hårde for alt** (lagene i `jolt.js`). Skier og støvler støder på kernen, og resten af kroppen støder på railets fulde form: et rundt rør eller en kasse, præcis som det er tegnet. Stolperne og pladerne under railene er også faste, og tegningen og fysikken bruger de samme mål (`#stolper` og `#plader` i `terrain.js`). Før sank skien op til 9 cm ned, og skinnebenet måtte gå fri af railet for ikke at slå mod det. Kører han ind i siden på et rail, styrter han nu 73 af 120 gange mod 38 før, mest fordi skiene rammer stolperne i stedet for at glide igennem dem (`tests/sim/siderail.mjs`).
- **Fjederen begynder 1 cm over stålet** (`LUFT` i `rider.js`). Så står han på overfladen i stedet for at synke ned i den, og der er 2,5 cm til at tage et slag af. Uden den centimeter sendte hans egne strakte ben ham op igen, når han kom op på et smalt rør midt i et kast (53 af 60 mod 60 af 60). Enderne af skien må give 1,5 cm mere, ellers hopper han af kasserne i et press (37 af 42 mod 42 af 42).
- Ligger et startsted eller et mærke inde i et rail, begynder han ved siden af det (`#vedSiden` i `sim.js`).
- **Fødderne holder skiene fladt mod railet** (`#flade` i `controller.js`). På tværs af et rør dykkede snuderne op til 46 grader ned om siden af det, og på et hårdt rør blev han så skubbet af. Det drejer ham aldrig: skiene bliver i den vinkel, spilleren har sat, og i et press bestemmer vægten.
- **Målt:** `tests/sim/fast.mjs` lader ham lande på rails i alle vinkler, køre ind i siden af dem, falde på dem, tabe en ski på dem og falde på kanter og vægge af sne. Intet må gå igennem, og en ski må højst være 5 cm inde i et rail. `tests/sim/snedyb.mjs` måler, hvor dybt skiene skærer i almindelig kørsel.
- **Nedslaget er dødt** (`#railForces` i `rider.js`). Stål giver ikke slaget tilbage. Det halverer, hvor meget han drejer på røret efter en hård landing (9 grader i snit mod 17).
- **Målt:** 216 af 216 kast på 90, 180 og 270 når enden af de lange rør, også når han kommer 0,3 m skævt og med 16,4-17 m/s (`tests/sim/roerkast.mjs`). Uden `#ligeUd` er det 136 af 240. `tests/sim/kastroer.mjs` viser et enkelt kast billede for billede, og `tests/sim/roernedslag.mjs` viser selve nedslaget for hvert fysikskridt.
- **Navnene:** lander han på tværs, hedder kastet «270 on», og forlader han railet på tværs, «270 off» (`tests/sim/railnavn.mjs`). Før blev 270 rundet op til 360. Dommen (Stomped, Clean, Sketchy, Saved it) regner både lige og helt på tværs som en ren landing på et rail.
- **Navn og grader på skærmen:** navnet på forrige trick viger, når der er et nyt gradtal eller greb at vise. I den korte park kan man være i luften igen, før navnet er væk.
- **Skyderen `Rail lock`:** 0 = ingen hjælp, 1 = den nye normale. Over 1 bliver kun låsen på midten stærkere.

Prøven er `tests/sim/railfri.mjs` (alle dele, eller fx `ski forbi v`). Kravet om ikke at vælte ved siden af de første rails prøves med `tests/sim/parktur.mjs <x> '{"slut":95}'`.

## Telefon

- Tomlerne bliver til de samme felter som controllerens pinde (`src/tommel.js`, ren regning uden DOM), så fysikken ved ikke, hvad man sidder med. `src/ui/touch.js` har fingrene, knapperne og fuld skærm, og `src/enhed.js` afgør én gang, om det er en telefon. På en computer er alt, som det var.
- Pindens midte er dér, hvor fingeren lander, og den følger med ud over kanten. Så virker et skift til den anden side med det samme.
- Et svirp slutter med, at fingeren forlader glasset. Pinden bliver stående, til han er ude over kanten, ellers mister kastet det meste af sin kraft. Det tæller som et svirp, hvis fingeren har været hurtig inden for 0,2 s, for mange standser et øjeblik, før de slipper.
- En tommelfinger kører i en bue. 17 grader skævt tæller derfor som lige (`ret`). Uden det landede prøvespilleren 126 af 150 hop, med det 138.
- **Prøv altid i den rigtige Safari (`tests/ios/koer.sh`, i simulatoren), ikke kun i Chrome med telefonmål.** Fire fejl kunne kun ses dér: `vmin` regner med skærmen uden Safaris linjer, så knapperne lå oven i hinanden (brug `dvmin`). Tidsstemplet på fingerens hændelser kan stå stille, så farten bliver nul (`#tid`). `:hover` hænger fast på den knap, man sidst rørte. Og et svirp kan komme som én eneste flytning.
- I Safari på tværs er der kun 292 af skærmens 402 punkter tilbage, når der er to faner. Fra hjemmeskærmen er der 402.
- Sporene i sneen er 3840 × 11520 punkter på en computer, men mange telefoner kan højst have 8192 på en led. Derfor 2560 × 7680 (`smaaSpor`). Skyggerne er 2048 mod 4096, skyggerne i kroge er slået fra, skoven har færre træer, og der tegnes højst 1,2 mio. punkter. Er telefonen presset, tegnes scenen helt ned til 45 % af det normale.
- `public/` har ikonet og manifestet til hjemmeskærmen. De kan ikke ligge inde i HTML-filen. Mangler de, virker spillet stadig, men ikonet bliver et bogstav.

## De andre spillere

- Alle er i det samme rum og ser hinanden køre, når de er på den samme bane. Antallet står øverst til højre, også mens menuen er åben. Der er ingen sammenstød: med forsinkelsen over nettet ville to maskiner aldrig være enige om, hvem der ramte hvem.
- **Ens eget spil kommer først.** Der ringes op 1,5 s efter, at spillet er klar. En anden rytter bygges i sin egen tråd (`src/render/anden-traad.js`) af den samme kode som ens egen, og tråden regner også hans tøj. Skærmen får ham i små bidder, ét trin pr. billede. Går noget galt hos de andre, slår `#sikkert` dem fra, og man kører videre alene.
- Han tegnes med tre kald (krop med ski, bukser og overdel), og kroppen flyttes af grafikkortet. Ens egen rytter er over 30 kald.
- En ny del på rytteren kommer selv med hos de andre, når den har farver pr. punkt eller et billede. Bruger den `bagved()` i `riderview.js`, skal navnet også ind i `BAG` i `anden-traad.js`. Mangler det, står der en advarsel i konsollen, og `tests/andrefalsk.mjs` bliver rød.
- Tråden har intet grafikkort. Regner tøjet noget dér, fx et relief, skal tegningen sendes råt og regnes på skærmens side (`trin` i `anden.js`). Ellers dør tråden, og han bliver aldrig tegnet.
- Hjelm, handsker, støvler, bindinger og hud får deres farver i shaderen. Den er ikke med hos de andre, så `overflade()` i `anden-traad.js` regner farven ud i hvert punkt. Får noget på rytteren sin egen shader, skal det også stå dér. Ellers bliver det hvidt hos de andre.
- Hans tøj har fysikkens eget net på 25 mm og ikke det fine (`fin.js`), og han er altid den grove udgave. Farverne er de samme: midlet over ryg, arme og ben ligger inden for 2-8 trin af 255 af ens egen.
- Er en anden nærmere end 0,9 m, toner han ud, og under 0,4 m er han helt væk. Alle begynder det samme sted, og uden det ville man stå inde i hinanden.
- Hver af de andre fylder ca. 38 MB i sin tråd, 9 MB på siden og 7-10 MB på grafikkortet på en telefon.
- **Der sendes stillinger og aldrig taster** (`src/pakke.js`): 262 byte 30 gange i sekundet til dem, der tegner en, og 4 gange til resten. De andre vises 0,1 s bagud, så en sen pakke kan nå frem, og længere bagud, hvis linjen er ujævn.
- De nærmeste tegnes: højst 8, 2 færre end maskinens kerner, og 3 på en telefon. Resten tæller kun med. Er grafikkortet presset (`game.tilpas()` har gjort scenen mindre skarp), ryger de fjerneste, til der er én tilbage.
- GitHub Pages kan kun udlevere filer. Browserne finder derfor hinanden gennem offentlige Nostr-relæer, som andre driver, og sender så direkte til hinanden (WebRTC). **Kun `src/net.js` kender Trystero**, så forbindelsen kan skiftes ud med en server. Der er ingen konto og ingen nøgler. Er relæerne nede, står der intet antal, og spillet er, som det var.
- Prisen er, at andre spillere kan finde ens IP-adresse, og at nogle lukkede net ikke kan være med, for der er ingen TURN-server. `See other players` under Sound & graphics slår det fra, og valget gemmes.
- Er der over 17 i rummet, taler man kun direkte med 16 af dem. De andre tæller med, men kan ikke ses.
- **Alt udefra er fra fremmede.** `pakUd` og `laesKort` holder hvert tal inden for menuernes grænser og godkender kun ord, spillet selv kender. Et nyt felt på tøjet eller kroppen skal derfor også ind i skemaet i `pakke.js`, ellers bliver det ikke sendt. `tests/sim/pakke.mjs` finder et outfit, der mister noget på vejen.
- Ændres pakkerne, skal `RUM` i `pakke.js` have et nyt tal. Ellers møder en fane med den gamle udgave den nye.
- **Prøver og robotter kommer aldrig ind i det rigtige rum** (`navigator.webdriver` i `main.js`). `?rum=navn` giver et prøverum, og et tomt navn er alene.
- Hver af de andre har et nummer i filmens maske (`gAux.g`), så udjævningen over tid ved, hvor langt netop han har flyttet sig. Uden det bliver han tværet ud i fart.
- **Er man alene, er alle spillets shadere præcis, som de var, og det må de blive ved med at være.** De andres bevægelse skrives først ind i filmen, når der kommer nogen (`medAndre()` i `post.js`), og deres skygger ganges på det færdige billede af scenen (`src/render/andenskygge.js`). I den første udgave slog sneens egen shader op i de andres skygger. Det kostede ca. 2 ms pr. billede i 2560 × 1440, også når der ingen var, alene fordi koden stod der. Nu er det 10,2 ms med og uden, målt skiftevis.
- Skyggens farve kommer fra en tabel med himlens og solens farve i hver lysstemning. Om natten regnes månens del ud i hvert punkt, for den svinger fra 17 til 100 % alt efter, hvor lamperne står. Ændres lyset, skal den måles igen, og `tests/andrefalsk.mjs` siger til: hans skygge skal have samme farve som ens egen i alle fem.

## Valg, jeg har truffet

- **Banen er Crab Park (`src/core/bjerg.js`), et helt bjerg med fem linjer side om side: 1,5 km fra toppen til huset i dalen.** Pro Line har ni store hop med 12-19 m borde og går lige ned fra toppen. Medium Line har mellemstore hop og jibs, Easy Line små hop, brede kasser og en slalom med hældning. Pro Rail Line har 14-30 m lange rails og en halfpipe til sidst, og Medium Rail Line kasser og brede rør. Alle linjer ender i Jib Park med trappe, S-rail, doghouse, to hjørner og en stor bue foran huset. Forbilledet er de store alpeparker.
- Hver linje skrives i `bjerg.js` som en række ting oppefra og ned (`hop`, `rails`, `knaek`, `pipe`). Byggeren finder selv stederne og regner bordenes højde ud, så afsættene får den radius, farten passer til. Et hop kan ikke stå i et sving; så stopper bygningen med en fejl.
- Alle linjer ligger på samme bjerg og følger dets lange hældning, så de aldrig ligger langt over hinanden. Kun bølgerne er linjens egne (`linjer.js`). Rail-linjerne har tungere sne (`glid`), så man kører 40-45 km/t på dem og 70 på Pro Line, selv om bakken er den samme.
- Svingene ligger de samme to steder på alle linjer, så der altid er lige langt imellem dem. Imellem linjerne er der pudder og træer, og net i ydersiden af svingene.
- Et rail i et sving skal have begge ender lige langt fra linjens midte. Blev det drejet efter svinget i sin start, stak enden 1,6 m ind over kørelinjen.
- Et gelænder (`gelaender`) begynder 4,6 m før kanten og følger sneen ned. Begyndte det på selve kanten, fløj han hen over de første 3-4 m af det.
- Et hjørne har ét bredt afsæt, og så vælger man selv vinklen: lige på over knækket eller skråt ud over siden. To afsæt ved siden af hinanden, et lige og et drejet, gav et trin på 33 cm i samlingen. Ydersiden er en blød skråning, man kan lande på og køre forbi på.
- **Et hop er skåret i ét stykke (`klods: true` på bordet, `former.js`).** Bordet begynder lige under kanten af afsættet, og siden er én plan væg fra tilløbet til knækket. Afsættene er smallest ved kanten og breder sig forneden ud til væggen. Før var afsæt og bord to former med hver sin side, og imellem dem var der et hak på op til 48 cm i den store park og 94 cm i den lille. `tests/sim/vaeg.mjs` går langs væggene og tåler højst 6 cm.
- Hoppet tegnes i ét net (`#klods` i `world.js`), hvor rækker og søjler ligger på de skarpe kanter. Væg og overside deler hjørner, så der aldrig er en sprække.
- På en stejl væg lægges sneens mønster på fra siden (`snow.js`). Set oppefra blev det trukket ned ad væggen i lange striber, der lignede camouflage i skyggen.
- En bue må højst krumme så meget, at det svarer til 0,7 g i den fart, man kommer med. Ellers letter han fra den. Byggeren sænker den selv.
- **Kortet** (`src/ui/kort.js`) er et pistekort med alle startsteder og et levende billede fra luften af det valgte sted. Man starter med den fart, man ville have haft, hvis man kom kørende oppefra (`FART` i `bjerg.js`, målt med `tests/sim/startfart.mjs`). Toppen er standard.
- Kortet vender, som man kører: starten nederst og nedad bakke op ad skærmen. Med toppen øverst og de samme sider var det et spejlbillede og passede ikke med billedet ved siden af. `tests/kort.mjs` sammenligner nålene med det levende billede.
- Sporene i sneen ligger på et kort, der gentager sig for hver 369 m. På et langt bjerg følger det rytteren, og det, der kommer ind i den ene ende, er urørt sne (`Tracks.foelg` i `snow.js`).
- Ting med samme materiale lægges sammen i stykker på 96 m (`park.js`), så over 120 rails kun koster nogle få tegnekald.
- Den lille park, Crab Park Mini, ligger stadig under Map (`LILLE` i `baner.js`): 452 m, 95 m ned og ca. 31 sekunder fra top til bund. Den er kort og tæt med vilje, så der er flow hele vejen: det næste kommer 2-3 sekunder efter det forrige. Først tre rails med den sorte rainbow i midten, så The Drop, muren med fem hop, tubes og Big Air. De næste punkter handler om den.
- Knækkene til knuckle hucks er små: 0,5-0,9 s og 8-15 m i luften uden at poppe. De første var på 2 s og 30 m, og det var alt for stort. Der er et sidespor med knæk på hver side af hoppene hele vejen ned.
- Medium- og large-hoppet ved tubes har en rød krabbe på afsættet og lander på hver sit lange, orange rør på 46 m. Uden styring er svævet ca. 14-17 m på medium og 17-20 m på large, og bagefter glider han 2,3 s på røret. Røret begynder ved knækket, og den øverste ende kommer op af sneen, så den, der lander kort, glider op på det. Det er kun 50 cm bredt, så rører man ikke venstre pind, holder hjælpen ham midt på afsættet helt ud til kanten (`midt: true`).
- Rørene slutter dér, hvor sneen er blevet flad (s 292). Endte de midt i bunden af bakken, svarede stødet til et fald på 1,9 m, og så væltede han efter enden, når han kom baglæns eller snurrede af. Nu er det 0,8 m. `tools/roerende.mjs` regner det ud for andre længder.
- XXL ved Big Air er det største hop: 2,2 s i luften mod 1,8-2,1 s ved siden af. Det er afstanden fra kanten til knækket, der afgør det, ikke vinklen: jo tættere kanten er på knækket, jo længere nede på landingen kommer han ned.
- Krabben er sprøjtet på landingerne, så man kan se dem fra luften.
- Den første park (Small, Medium, Large, XXL, 7 rails, carving og pudder) er der stadig som Crab Park Classic under Map. De fleste ældre prøver kører på den.
- Gemmenøglen i browseren hedder stadig `tordenparken-1`, så gamle outfits og baner følger med. En gemt standardbane med det gamle navn får det nye, og en ombygget bane beholder sit.
- Mærket er en krabbe set forfra med paraderne oppe (`src/render/logo.js`). Otte ben holder om otte bogstaver, og ordet er knækket i samme vinkel som skjoldet. Det er rene stier i én farve i fire udgaver: krabbe, krabbe med ord, ord, og en forenklet til 16-32 punkter. Tegn det altid med `krabbe()` eller `logoSvg()`, så kanten får skarpe spidser.
- Startbilledet (`src/ui/start.js`) og ikonet i fanen skrives ind i `index.html`, når der bygges, og koden ligger nederst i filen. Så kan startbilledet ses, før koden er læst.
- På ski vælger mærket selv den af outfittets farver, der kan læses på bunden. Flagene lyser igennem, fordi solen næsten altid står foran rytteren.
- Toppen ligger lige over rainbowen. En ny spiller, der intet rører, glider den, lander The Drop, muren, tubes og Big Air og ruller ud i bunden. Det gælder på hele bredden: `tests/sim/parktur.mjs` prøver 29 spor.
- Når spilleren ikke styrer, retter han selv ind på midten af det nærmeste hop eller ud i sidesporet, så han aldrig rammer siden af en blok (`#linje` i `controller.js`). Rører man venstre pind, slipper hjælpen. I den gamle park holder han på samme måde fri af de store blokke, når han kører forbi ved siden af dem. Fra `Rails` klarede han 4 af 7 starter før og 7 af 7 nu. Kommer han for tæt på til at nå ind på banen, før dens side bliver en væg, sender hjælpen ham udenom. Før trak den ham ind i væggen: 255 af 276 kom forbi før og 275 nu, målt på begge parker.
- Første gang viser en træner fem trin: vrid op, kast, grib fat, sving og rail. Den kan vises igen under Styring.
- Hoppene passer til den fart, et helt løb giver. Startsteder ved hvert hop giver samme fart med det samme.
- **Fra Top starter han med 20 km/t.** Før begyndte turen helt stille, og med tomlerne manglede der fart til hoppene. Prøverne så det ikke: den, der ikke rører noget, har altid mest fart, og selv han landede kun 3 m forbi knækket på muren. Derfor kører `tests/sim/tommeltur.mjs` hele turen med to skæve tommelfingre, der sigter og kaster. Over bordet på samme 48 ture: 80 af 119 hop før, 104 af 109 nu. Styrt: 24 før, 26 nu. Fra midten uden styring lander han 8-14 m forbi knækket på alle tre store hop.
- **Farthjælpen må kun løfte de langsomme op til den fart, hoppet er bygget til.** Den første udgave slap først 2 m/s over målet og sigtede op til 8 m ned på alle hop. Så blev svævet 0,2-0,4 s længere, og kast, butters og greb, der er afstemt til det gamle svæv, nåede for langt rundt: butters ud over kanten faldt fra 30 til 10 af 32, og landinger med greb fra 64 til 54 af 72. På hoppene med et rør bag sig var 8 m også for meget: 3 af 20 kast landede skævt på røret mod 0 med 4 m.
- Mærket har sin egen fart fra 0 til 120 km/t, og den gælder præcis, også når tyngden er ændret (de faste startsteder følger stadig tyngden). Det kan sidde på tværs af en stejl bakke, i pudder eller lige før et hop, så starten dér kører et kvart sekunds fysik på stedet, før den vises (`src/core/rolig.js`). Mærket gemmes for hver bane sammen med sneens form omkring det. Bygges der oven på det, er det væk, til banen er som før (`src/core/maerke.js`). `tests/sim/maerke.mjs` måler begge dele.
- Hjælpen ved rails er med vilje svag. Ellers bliver man trukket op på railet og sat i 50-50, når man ikke vil. Den står under Rails ovenfor, og styrken kan ændres i menuen.
- `Landingsrefleks` lægger lige nok i et flip til at nå rundt og samler eller strækker kroppen i luften. Sæt den på 0 for at gøre alting selv.
- På bræt peger venstre pind mod den kant, hånden skal gribe i: tåsiden eller hælsiden.
- Træer og master er forhindringer. Rammer man dem, er turen slut.
- Tøj, hjelm, luffer og støvler er beregnet ud fra tal, så alt kan ændres. Der er ingen billed- eller lydfiler.
- Lyden laves af støj og toner, mens man spiller. Replay og video bruger samme lyd.
- Jibbers' fælles bibliotek med baner er udeladt, fordi det kræver en server. Baner, replays og videoer er filer.
- Kameraet følger farten, men ikke kroppens små ryk, og det læner sig med i svingene. Rykkene er faldet med ca. tre fjerdedele (`tests/kamera.mjs`). `Fisheye filmer` er en ven på ski lige bagved, som bliver på sneen og filmer opad. `Helmet cam` og `Body cam` sidder på hjelmen og brystet og ryster lidt mere, jo hurtigere det går.
- Billedet går gennem spillets egne shaders (`post.js`): scenen tegnes i HDR i 75 % størrelse og bygges op til fuld skarphed over flere billeder, og så kommer glød, solstråler, sløring ved fart, linse, farver og korn. Rytteren er altid skarp. Filmkurven (AgX) ruller lyset blødt af, så sneen beholder sin form i solen, og en lysmåler stiller kameraet ind efter billedet.
- Alle materialer skriver også i et ekstra billede (`gAux`, se `luft()` i `himmel.js`): hvor meget af lyset der kommer fra himlen, hvor rytteren er, og hvor sneen glimter. Et nyt materiale i scenen skal gennem `luft()`, og en egen shader skal selv skrive `gAux`.
- **Udjævningen over tid ved, hvor hver del af rytteren var i forrige billede (`krop.js`).** Krop, ski og stave er kapsler med hver sin flytning og drejning, og tøjet husker sine egne punkter (`fin.js`) og skriver selv, hvor langt det har flyttet sig på skærmen. Regnes han som ét stift stykke, rammer den hænderne 16-20 billedpunkter forkert i et afsæt. Så bliver hans omrids til en trappe, og trykket på ryggen smøres ud. Skarphedsfilteret til sidst slipper kanter mellem mørkt og lyst, ellers laver det trappen igen.
- Tøjet er delt i to: fysikken regner på masker på 25 mm (`cloth.js`), og grafikkortet deler dem i 6 mm og folder stoffet (`fin.js`). Stoffet er syet lidt for langt over håndled, albue og støvle, og så lægger folderne sig selv. `stof.js` og `vaev.js` giver hvert stof sin vævning. Længere væk tegnes en grovere udgave.
- Hjelm (`hjelm.js`), briller (`briller.js`), hoved (`hoved.js`), og handsker, støvler og bindinger (`udstyr.js`) er regnet som flader og har hver to udgaver: en fin tæt på og en grov på afstand.
- **Stave er et valg i garderoben og slået fra som standard (`stave.js`).** Hver stav er ét stift legeme, der hænger løst mellem tommel og pegefinger. Tyngde, vind og håndens ryk svinger den, og en blød fjeder og fingrene holder igen. Er krop, ski eller sne i vejen nu eller om 45 ms, glider den fri i billedet og tilbage igen. Ligger hånden selv inde ved låret, må staven også gøre det dér. Skulle den helt fri, drejede den 44 grader på tre billeder. Stavene ses kun: fysikken ved ikke, at de er der, så et trick er det samme med og uden. På afstand tegnes skaftet aldrig smallere end godt halvandet billedpunkt, for ellers bliver det stiplet.
- **Snerøg og stænk tegnes for sig, når scenen er færdig (`spray.js`, `roeg` i `post.js`).** Så kan hver sky læse, hvor langt der er til det, den møder, og tone ud dér. Før skar skyerne en hård kant gennem ben og ski. Røgen tynder også ud på vej mod kameraet: efter en landing på XXL var 26 % af ham tilbage at se i det værste øjeblik, nu er det 51 %. På Big Air 14 % før og 30 % nu. Korn er små streger i den retning, de farer hen over billedet, og fylder højst fire punkter til hver side. Fulgte de røgens størrelse, blev de til store, bløde kugler foran kameraet.
- Alle pas i `post.js` køres én gang i det første billede, mens der indlæses. Ellers bliver de oversat midt i det første hop, og det hakker.
- Himlens farve regnes ud fra, hvordan luft spreder lys, og solens farve og disen foran fjeldene kommer af samme regnestykke (`himmel.js`). Skyerne er rumfang, som lyset følges ind igennem. Det hele regnes én gang pr. lysstemning. Nordlyset regnes for hvert billede.
- Solens skygger ligger i tre kort (`skygge.js`): hele banen, 64 m omkring rytteren og rytteren selv. Kun det sidste tegnes for hvert billede. På sneen er de faste skygger desuden bagt ned i ét kort set oppefra. Skygger i kroge ligger i `ao.js`.
- Sneens riller, klumper og gamle spor tegnes én gang ved opstart (`sneflade.js`). Fjeldenes kløfter skæres på grafikkortet efter samme princip: vandet løber ned ad bakken (`fjeld.js`).
- Tæt på er en gran et par hundrede grene. Længere væk er den et billede af det samme træ fra otte sider, så der kan stå over 20.000 (`skov.js`). Træerne langs pisten står, hvor `terrain.js` siger, for dem kan man køre ind i.
- Det, der står foran, tegnes først (`forfra` i `world.js`): rytter, hop og ting, sne, skov, fjelde og til sidst himlen. three går ellers efter materialernes nummer og regner så skov og fjelde ud bag hop og rytter. Det sparer 0,2-1,0 ms pr. billede i 2560 × 1440, målt syv steder. Et nyt materiale, der ligger langt væk, skal have en plads i `userData.plads`, ellers bliver det tegnet sammen med hop og ting.
- Grafikken koster mest om natten. I 2560 × 1440 uden loft kører den lille park med 118 billeder i sekundet om formiddagen, 113 ved solnedgang, 117 i overskyet og 95 om natten. Den store park med skærmsynk ligger på 102-114 om formiddagen og 88-95 om natten. `tests/park.mjs --kun=fps` kræver, at 99 % ligger over 60: solnedgang og overskyet klarer det (61-63), formiddag og nat ligger lige på grænsen (59-60).
- Tøjet, hjelmene og snerøgen er kommet til efter de målinger. De koster 8-11 % i dagslys: 94-95 billeder i sekundet mod 101-105, målt på skift. Om natten er målingerne for spredte til at sige noget sikkert: 88, 85 og 74 før, 81 og 80 nu.
- Syv looks, og `Egen shader` er en editor i spillet: man skriver GLSL, ser det med det samme og får fejl med linjenummer. Koden gemmes i browseren og kan gemmes som fil.
- Har man aldrig selv ændret stillingen, får man den nye, afslappede. Egne ændringer bliver stående. `Løs stil` under Grabs og stance skruer op og ned for den: 0 % er rank og ens i begge sider.
- Alle valg gemmes i browseren på den computer, man spiller på.
- Under indlæsningen (ca. 3 sekunder) køres et usynligt hop, rail og styrt igennem, så browseren har oversat koden, før det gælder. Når det første billede er tegnet, oversættes alle shadere, også til det, der ikke er i billedet endnu (`klar` i `post.js`). Ellers sker det midt på turen.
- Tøjet regnes ca. 300 gange i sekundet: 5 trin pr. billede ved 60 Hz og 3 ved 120 Hz.
- Tøjets regnestykke ligger i `src/render/cloth.c` og er oversat til WebAssembly. Det er fire gange hurtigere end det samme i JavaScript (5,4 → 1,3 ms pr. billede). Den færdige kerne ligger i `cloth-kernel.js`, så spillet kan bygges uden andet end Node. Retter du i `cloth.c`, så kør `npm run kerne` bagefter. Det kræver Homebrews LLVM.
- Er grafikkortet presset, tegnes scenen lidt mindre, ned til 60 % af det normale (45 % på en telefon), så farten holder. Teksten er altid skarp. Det kan slås fra under Lyd og billede.

## Filer

- `src/core/`: ren simulering, kører også i Node. `config.js` har alle tal, man kan justere.
- `src/render/`: sne, verden, rytter, tøj, stænk og kamera. `himmel.js`: himmel, skyer og luften foran alting. `skygge.js` og `ao.js`: skygger. `snow.js` og `sneflade.js`: sneen. `fjeld.js`, `skov.js` og `lift.js`: fjelde, graner, stolelift og lysmaster. `post.js`: filmen.
- `src/ui/`: startbillede, HUD, menuer, baneværksted og replaylinje.
- `src/audio.js`, `src/replay.js`, `src/input.js`, `src/game.js`, `src/main.js`.
- `src/andre.js`: hvem af de andre spillere der tegnes, og hvornår. `src/net.js`: forbindelsen. `src/pakke.js`: det, der sendes, og kontrollen af det, der kommer ind (ren regning uden DOM). `src/render/anden-traad.js`, `src/render/anden.js` og `src/render/andenskygge.js`: en anden rytter, bygget i en tråd og tegnet på skærmen med sin skygge.
- `tests/sim/pakke.mjs`: pakkerne, også med skrald. `tests/andrefalsk.mjs`: hvem der tegnes, omklædning, læk og fejl, uden net. `tests/andre.mjs`: rigtige browsere i et prøverum. `tests/net.mjs 20`: mange i samme rum uden spil. `tests/andrefart.mjs`: hvad de koster i billeder i sekundet. De to med net kræver, at mindst ét relæ er oppe.
- `src/core/bjerg.js`: den store park. `src/core/linjer.js`: linjernes midte, bredde og bølger, halfpipen og træerne imellem. `src/render/park.js`: alt det, der står på bjerget. `src/ui/kort.js`: kortet. `tools/linjer.mjs` kører hver linje igennem på et sekund og viser fart, svæv og radius på hvert hop. `tools/kort.mjs` tegner bakken oppefra, og `tools/tjekbane.mjs` ser, om en bane kan gemmes uden at miste noget.
- `tests/sim/linjetur.mjs`: hele turen ned ad hver linje. `bredde.mjs`: hele bredden forbi hver eneste ting. `vaeg.mjs`: om hoppenes sider er glatte. `railtur.mjs`: hvert rail fra ende til anden. `startfart.mjs`: farten ved hvert startsted. `tests/kort.mjs`: kortet i Chrome med tastatur, controller, mus og telefon. `tests/flade.mjs`: er den sne, man ser, den samme som den, man kører på? Den finder flader, der hænger i luften, og trin, man ikke kan se.
- `src/core/baner.js`: de andre baner. `src/core/former.js`: den skulpterede sne (borde, afsæt, kupler). `tools/linje.mjs` regner farten igennem en bane på et sekund, `tools/hoejde.mjs` finder højden på et bord, `tools/roerende.mjs` viser stødet efter enden af et langt rør, og `tools/snit.mjs` viser højde og hældning på tværs.
- `tests/park.mjs`: den lille park i Chrome: linjen uden styring, knuckle hucks, muren, rørene, Big Air og farten i alle fire slags lys. I `tests/sim/` prøver `parktur.mjs` (uden styring), `parkhop.mjs` (tricks på hvert hop), `huck.mjs` (knuckle hucks), `haeld.mjs` (passer hældningen til sneen?) og `ens.mjs` (er den gamle bane uændret?).
- `src/tommel.js`, `src/ui/touch.js`, `src/ui/touch.css`, `src/enhed.js`: styringen på telefon. `tests/sim/tommel.mjs`: skæve, urolige tommelfingre mod controlleren på de samme kast. `tests/sim/tommeltur.mjs`: hele turen med tomlerne (`HJ=0` foran slår farthjælpen fra). `tests/sim/fartvindue.mjs`: hvor hurtigt han skal køre i dalen før hvert stort hop. `tests/mobil.mjs`: plads på 11 skærme, to fingre på én gang, fuld skærm, vending og controller i Chrome. `tools/ikon.mjs` tegner `public/ikon.png` igen, når mærket ændres.
- `tests/crabpark.mjs`: navn, mærke, gamle baner og gemte valg i den byggede fil, med billeder af det hele.
- `tests/sim/run.mjs`: fysikprøverne samlet (`--gear=ski`, og `--kun=` med begyndelsen af prøvens navn). `tests/sim/arme.mjs`: lange arme, der svinger med højre pind. `tests/sim/butter.mjs`: butters, sidestabilitet, spin på enden, ud over kanten og press på rails. `tests/sim/butterspor.mjs`: én butter skridt for skridt. `tests/sim/bue.mjs`: buer den tegnede ski jævnt? `tests/sim/haardesving.mjs`: holder skiene sporet i hårde sving? `tests/sim/fold.mjs`: tuck og strakt i luften. `tests/sim/maerke.mjs`: farten fra mærket. `tests/spil.mjs`: hovedprøven i Chrome. `tests/ny.mjs`: en ny spillers første minut. `tests/ps4.mjs`: PS4-controlleren, også når browseren kun giver rå knapper. `tests/film.mjs`: looks og egne shaders. `tests/klip.mjs`: laver en video af en tur med fast styring. `tests/grebtid.mjs`: hakker det, når hånden rækker ud? `tests/kamera.mjs`: hvor roligt er billedet? `tests/gpubrug.mjs`: hvem bruger grafikkortet? `tests/presset.mjs`: to spil på én gang, så de slås om grafikkortet. `tests/laek.mjs`: efterlader skift af tøj, udstyr og lys noget i hukommelsen? `tests/stave.mjs`: går stavene gennem noget, ryster de, og er svinget ens ved alle billedhastigheder? `tests/shot.mjs`: skærmbilleder af en bestemt situation. Resten i `tests/sim/` er måleværktøjer til én ting ad gangen, og hver fil begynder med, hvordan den bruges.
- `tools/logo/`: tegningen bag krabben og ordet. `npm install --no-save paper && node tools/logo/byg.mjs` skriver `src/render/logo.js` igen.
- `tests/migrering.mjs`: gamle gemte valg i nyeste udgave. `npm test` kører kun ski, og `npm test -- --board` tager snowboardet med.
