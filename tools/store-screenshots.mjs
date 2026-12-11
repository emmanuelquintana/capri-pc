#!/usr/bin/env node
// Guion reproducible para las capturas de la ficha. No descarga ni publica nada.
// Cuando exista un entorno demo de la app, este listado puede pasarse a Playwright.
const shots = [
  ['01-companera.png', 'Capri visible sobre el escritorio, con el chat abierto y la interfaz en español.'],
  ['02-chat.png', 'Conversación con IA gratuita sin clave; mostrar la respuesta y el selector de idioma.'],
  ['03-vestidor.png', 'Vestidor con varios trajes y la vista previa del personaje.'],
  ['04-musica.png', 'Apartado Música con controles de reproducción y mini barra.'],
  ['05-juegos.png', 'Sala de juegos con un minijuego abierto.'],
  ['06-ajustes.png', 'Ajustes mostrando privacidad, micrófono opcional y proveedor de IA.'],
];
console.log('Capturas requeridas (PNG, idealmente 1920x1080):');
for (const [file, script] of shots) console.log(`- ${file}: ${script}`);
console.log('\nEste script solo imprime el guion; la toma final debe hacerse con una build demo de Capri.');
