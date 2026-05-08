# Relevamientos de riesgo ACA

Repo sin subcarpetas para cargar directo en GitHub Pages o Vercel.

## Archivos

- `index.html`
- `style.css`
- `app.js`
- `config.js`
- `Code.gs`
- `logo-aca.png`

## Corrección incluida

La lista de CDC funcionaba porque la app leía `data.cdc`.

La hoja REFERENCIA no cargaba porque el Apps Script devuelve la propiedad `reference`, mientras algunas versiones anteriores del frontend buscaban `referencia`.

Esta versión lee ambas opciones:

```js
const rawRef = data.reference || data.referencia || [];
```

Además, `Code.gs` devuelve ambos nombres para evitar futuros errores:

```js
return {
  ok: true,
  reference: reference,
  referencia: reference,
  cdc: cdc
};
```

## Apps Script

1. Abrir Google Sheet.
2. Extensiones > Apps Script.
3. Pegar el contenido completo de `Code.gs`.
4. Guardar.
5. Implementar > Administrar implementaciones > Editar.
6. Crear nueva versión.
7. Ejecutar como: yo.
8. Acceso: cualquier persona con el enlace o configuración interna que permita el acceso.

## Frontend

En `config.js` ya está configurada la URL actual de Apps Script.

Subir todos los archivos sueltos al repo.
No subir el ZIP entero.
