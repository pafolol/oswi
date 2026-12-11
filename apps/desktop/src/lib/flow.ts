/** Spanish labels for the React Flow canvas (zoom controls and keyboard hints). */
export const flowLabels = {
  "node.a11yDescription.default": "Presiona Enter o espacio para seleccionar. Presiona Escape para cancelar.",
  "node.a11yDescription.keyboardDisabled": "Presiona Enter o espacio para seleccionar. Presiona Escape para cancelar.",
  "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }: { direction: string; x: number; y: number }) => `Se movió el elemento seleccionado (${direction}). Nueva posición, x: ${x}, y: ${y}`,
  "edge.a11yDescription.default": "Presiona Enter o espacio para seleccionar la conexión.",
  "controls.ariaLabel": "Controles del lienzo",
  "controls.zoomIn.ariaLabel": "Acercar",
  "controls.zoomOut.ariaLabel": "Alejar",
  "controls.fitView.ariaLabel": "Ajustar a la vista",
  "controls.interactive.ariaLabel": "Activar o desactivar la interacción",
  "minimap.ariaLabel": "Minimapa",
  "handle.ariaLabel": "Conector",
};
