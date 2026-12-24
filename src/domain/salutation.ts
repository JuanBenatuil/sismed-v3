import { normalizeText } from './patient'

/**
 * Primeros nombres comunes en Chile, sin tildes. Los que sirven para ambos (Alexis, Noa, Ariel, Cris…)
 * se dejan fuera a propósito: con ellos sale 'Estimado/a' (#131).
 */
const FEMALE = `
abigail adela adelaida adriana africa agata agustina aida ailin aileen ailyn aime ainara ainhoa aitana
alba albertina alejandra alessandra alexandra alicia alison allison alma amalia amanda amaya amelia
america amparo ana anabel anahi anais analia anastasia andrea angela angelica angelina angeles anita
antonella antonia araceli arantza arlette ashley astrid audrey aurora ayleen aylin azucena barbara
beatriz belen benedicta benita berenice bernardita bernarda bertha berta betsabe bianca blanca brenda
brigida brigitte brisa brunilda camila candelaria carla carlota carmen carmela carolina casandra
catalina cecilia celeste celia celinda cinthia cintia clara clarisa claudia clementina colomba concepcion
constanza consuelo coral corina cristina cynthia dafne daisy daniela dayana deborah debora delfina delia
denisse diana dina dolores dominga dora doris edith elba elcira elena eliana elisa elisabet elisabeth
elizabet elizabeth elsa elvira emelina emilia emily emma encarnacion erika ernestina esmeralda esperanza
estefani estefania estefany estela ester esther estrella eugenia eulalia eva evelyn fabiola fanny fatima
fabiana felicia fernanda filomena flavia flor florencia francisca francesca gabriela gema genesis
georgina geraldine gertrudis gilda gina giovanna gisela gisella giselle gladys gloria gracia graciela
grecia gregoria greta grisel guacolda guadalupe guillermina haydee hayde heidi helen helena hermelinda
herminia hilda hortensia ignacia ines ingrid irene iris irma isabel isabella isidora ivania ivanna
ivette ivonne jacqueline jael jaqueline jasmin javiera jazmin jeannette jeannette jenifer jennifer jenny
jessica jesica jimena joanna joaquina johana johanna josefa josefina judith julia juliana julieta
karen karin karina karla katherine katerine kathia katia katty kiara lady laura leila lena leonor
leontina leslie leslye leticia lia lidia ligia lilian liliana lily linda lisette lissette liz lorena
loreto lourdes lucero lucia luciana lucrecia ludmila luisa luna luz lydia ma macarena madelaine
madeleine magaly magdalena magnolia maia maite maitena makarena malena manuela mara marcela margarita
maria mariana maribel maricel mariela marina marisol marisa maritza marjorie marlene marta martha
martina matilde maura maureen maya mayra mayte melanie melany melissa melisa mercedes mery mia micaela
michelle mila milagros milena millaray mireya miriam mirta mirtha monica montserrat myriam nadia nancy
natacha natalia nataly nathalie nathaly nayadet nelly nicol nicole nidia nieves ninoska noelia noemi
nora norma nubia nuria ofelia olga olivia orfelina oriana pabla paloma pamela paola pascale pascuala
pascualina pastora patricia paula paulette paulina paz pia pilar priscila priscilla purisima rafaela
ramona raquel rayen rebeca regina renata rina rita roberta rocio rosa rosalba rosalia rosalind rosario
rosaura roxana rosemarie ruby ruth sabina sabrina sally sandra sara sarah scarlett scarlet selma serena
silvana silvia simona sofia solange soledad sonia sonnia stephanie stephany susana suzanne tabita tamara
tania tatiana teodora teresa teresita thiare tiare trinidad ursula valentina valeria vanesa vanessa
veronica vicenta victoria vilma violeta virginia viviana wanda ximena yanet yanette yasna yenifer
yesenia yessica yocelyn yohana yolanda yvonne zaida zoe zoila zulema
`

const MALE = `
aaron abel abelardo abraham adan adolfo adrian agustin alan alberto aldo alejandro alfonso
alfredo alonso alvaro amado amador amaro amaru ambrosio amadeo anastasio andres angel anibal anselmo
antonio ariosto aristides armando arnaldo arnoldo arsenio arturo augusto aurelio axel baltazar bartolome
bastian baudilio beltran benedicto benito benjamin bernabe bernardino bernardo blas boris braulio brayan
brian bruno bryan calixto camilo carlos cayetano cesar christian christopher ciro claudio clemente
cornelio cristian cristobal damian daniel dante dario david demetrio diego dionisio domingo edgar
edgardo edison edmundo eduardo edward efrain eladio elias eliecer eliseo eloy emanuel emiliano emilio
enrique erasmo eric erick erik ernesto esteban eugenio eusebio evaristo ezequiel fabian fabio fabricio
facundo faustino fausto federico felipe felix fermin fernando fidel filiberto flavio florencio
francisco franco freddy gabriel gael gaspar gaston genaro geronimo gerardo german gilberto gino giovanni
gonzalo gregorio guido guillermo gustavo hans hector heriberto hermes hernaldo hernan hipolito homero
horacio hugo humberto ian ignacio iker ismael isaac isaias israel ivan jacinto jacob jaime jairo javier
jeremias jeronimo jesus jhon joaquin joel johan john jonatan jonathan jordan jorge jose josue juan
julian julio kevin lautaro lazaro leandro leo leon leonardo leonel leopoldo lisandro lorenzo lucas
luciano lucio luis mailson manuel marcelino marcelo marcial marco marcos mariano mario martin mateo
matias mauricio mauro maximiliano maximo melchor miguel milan mirko misael modesto moises nahuel
napoleon nathan nelson nestor nibaldo nicanor nicolas noel norberto octavio olegario omar orlando oscar
osvaldo oswaldo pablo pascual patricio patrick paulo pedro pio rafael raimundo ramiro ramon raul
raymundo reinaldo renato rene reynaldo ricardo richard rigoberto robert roberto rodolfo rodrigo roger
rogelio rolando roman romualdo ronald ronaldo ronny ruben rudy rufino salomon salvador samuel santiago
santos saul sebastian segundo serafin sergio servando silvestre simon teodoro thomas tiago timoteo tito
tobias tomas ulises uriel valentin valeriano vicente victor vladimir waldo walter washington wenceslao
wilfredo william wilson yerko yonathan zacarias
`

const BY_NAME = new Map<string, 'Estimada' | 'Estimado'>([
  ...FEMALE.trim()
    .split(/\s+/)
    .map((n) => [n, 'Estimada'] as const),
  ...MALE.trim()
    .split(/\s+/)
    .map((n) => [n, 'Estimado'] as const),
])

/**
 * Saludo del correo según el primer nombre. Se calcula al escribir cada correo, sin preguntar ni guardar;
 * si no se reconoce, 'Estimado/a' (el médico puede corregirlo en el texto antes de enviar).
 */
export function salutationFor(name: string): 'Estimada' | 'Estimado' | 'Estimado/a' {
  const first = normalizeText(name).split(/[ -]/)[0].replace(/\.$/, '')
  return BY_NAME.get(first) ?? 'Estimado/a'
}
