import * as THREE from 'three'

/**
 * Dibujo liviano para tarjetas gráficas débiles (tabletas y celulares de entrada, como la Adreno 610).
 * En esos equipos casi todo el tiempo se va en calcular cada píxel, así que se abarata el píxel:
 *   - la luz es difusa simple, sin brillo especular físico (GGX) ni dispersión múltiple;
 *   - el grado de color va dentro del material y no en pasadas de pantalla completa aparte.
 * Cambia los trozos de shader de three.js para toda la página: llamar antes de compilar, y solo en esos equipos.
 */
let applied = false

export function applyFastShading() {
  if (applied) return
  applied = true
  const chunk = THREE.ShaderChunk as Record<string, string>

  chunk.lights_physical_fragment = /* glsl */ `
    PhysicalMaterial material;
    material.diffuseColor = diffuseColor.rgb;
    material.metalness = metalnessFactor;
    material.roughness = clamp( roughnessFactor, 0.06, 1.0 );
    material.diffuseContribution = diffuseColor.rgb * ( 1.0 - 0.6 * metalnessFactor );
    material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
  `

  // La compensación de energía del brillo físico lee una textura por píxel: acá no se usa.
  chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(/material\.dfg = texture2D\([^;]*;/, 'material.dfg = vec2( 1.0, 0.0 ); material.specularColorBlended = vec3( 0.04 );')

  const pars = chunk.lights_physical_pars_fragment
  const from = pars.indexOf('void RE_Direct_Physical')
  const to = pars.indexOf('#define RE_Direct')
  if (from < 0 || to < 0) return
  const args =
    'const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight'
  chunk.lights_physical_pars_fragment =
    pars.slice(0, from) +
    /* glsl */ `
    void RE_Direct_Physical( const in IncidentLight directLight, ${args} ) {
      reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
    }
    void RE_IndirectDiffuse_Physical( const in vec3 irradiance, ${args} ) {
      reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
    }
    void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, ${args} ) {
      float edge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
      vec3 f = material.specularColor + ( 1.0 - material.roughness ) * edge * edge * edge * 0.6;
      reflectedLight.indirectSpecular += radiance * f;
      reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * material.diffuseContribution;
    }
    ` +
    pars.slice(to)

  // El mismo grado de color de la pasada "de lente" (ver index.ts), aplicado al salir de cada material.
  chunk.tonemapping_fragment = /* glsl */ `
    #if defined( TONE_MAPPING )
      float zvL = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
      gl_FragColor.rgb = max( mix( vec3( zvL ), gl_FragColor.rgb, 1.2 ), 0.0 ) * mix( vec3( 0.94, 0.98, 1.08 ), vec3( 1.05, 1.0, 0.93 ), smoothstep( 0.02, 0.45, zvL ) );
      gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
    #endif
  `
}
