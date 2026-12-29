/**
 * Só o que o jogo usa do Babylon. O pacote inteiro traz editores, física, realidade virtual e muito mais, e tudo isso ia
 * para o ficheiro do jogo: aqui aponta-se para cada peça (o vite.config.ts troca `@babylonjs/core` por este ficheiro).
 * Os `import` sem nome ligam funções que o Babylon acrescenta às suas classes; se faltar algum, a chamada dá erro.
 */
import '@babylonjs/core/Culling/ray';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.multiRender';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Rendering/outlineRenderer';
import '@babylonjs/core/Rendering/prePassRendererSceneComponent';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateRibbon } from '@babylonjs/core/Meshes/Builders/ribbonBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';

export const MeshBuilder = { CreateBox, CreateCylinder, CreatePlane, CreateRibbon, CreateSphere, CreateTorus };
export { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
export { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
export { Camera } from '@babylonjs/core/Cameras/camera';
export { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
export { Constants } from '@babylonjs/core/Engines/constants';
export { Engine } from '@babylonjs/core/Engines/engine';
export { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
export { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
export { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
export { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
export { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
export { Effect } from '@babylonjs/core/Materials/effect';
export { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
export { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
export { Material } from '@babylonjs/core/Materials/material';
export { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
export { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
export { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
export { Texture } from '@babylonjs/core/Materials/Textures/texture';
export { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
export { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
export { Frustum } from '@babylonjs/core/Maths/math.frustum';
export { Plane } from '@babylonjs/core/Maths/math.plane';
export { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
export { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
export { Mesh } from '@babylonjs/core/Meshes/mesh';
export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
export { SubMesh } from '@babylonjs/core/Meshes/subMesh';
export { SmartArray } from '@babylonjs/core/Misc/smartArray';
export { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
export { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
export { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
export { Scene } from '@babylonjs/core/scene';
