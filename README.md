# Portafolio Kevin Melo Mancilla

Sitio estático: HTML, CSS y JavaScript, sin dependencias ni pasos de compilación.

## Contenido
- `index.html`: página del portafolio
- `js/visor.js`: réplicas interactivas de los reportes Power BI
- `data/`: datos ficticios de las réplicas (JSON)
- `img/`: capturas difuminadas e imágenes de las réplicas

## Publicar gratis en GitHub Pages
1. Cree un repositorio público llamado `kmelo.github.io` (reemplace `kmelo` por su usuario de GitHub) o cualquier otro nombre.
2. Suba todos estos archivos a la raíz del repositorio, conservando las carpetas.
3. En el repositorio: Settings > Pages > Source: "Deploy from a branch", rama `main`, carpeta `/ (root)` > Save.
4. En uno o dos minutos el sitio queda en `https://kmelo.github.io` (o `https://usuario.github.io/nombre-repositorio`).

## Probar en el computador
Abrir `index.html` con doble clic muestra la página, pero las réplicas no cargan sus datos (el navegador bloquea la lectura de archivos locales).
Para probarlo completo, en esta carpeta ejecute:

    python -m http.server 8000

y abra http://localhost:8000

## Agregar enlaces de GitHub y CV
En `index.html`, busque la línea `const LINKS = { github: '', cv: '' };` y escriba las URL entre las comillas.
