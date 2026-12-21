# Raia

Jogo de estratégia e construção de reino passado na Raia Alentejana. PWA para browser e telemóvel, totalmente offline.

Estado: **passo 2 — protótipo técnico** (relevo real de Marvão e Castelo de Vide, vegetação, vilas amuralhadas, câmara de estratégia, PWA offline). Documento de design: ver o doc partilhado no projeto.

## Correr

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # para abrir no telemóvel na mesma rede Wi-Fi
npm run build && npm run preview   # versão PWA (offline) em http://localhost:4173
```

Parâmetros de URL: `?q=low` ou `?q=high` força a qualidade.

## Estrutura

| Ficheiro | O quê |
| --- | --- |
| `src/terrain.ts` | Relevo real (Copernicus DEM 30 m), cores do solo e sombreado cozido |
| `src/vegetation.ts` | Montado (sobreiro, azinheira), castinçal, olival em linhas, esteva e rochas, por instâncias em quadrículas |
| `src/settlement.ts` | Vila amuralhada gerada a partir do planalto real: muralha, cubelos, castelo, torre de menagem, cisterna, igreja, casario caiado |
| `src/camera.ts` | Câmara de estratégia (arrastar, pinça, rodar) |
| `src/i18n.ts` | Português e inglês |
| `public/data/terrain.*` | Recorte do relevo (gerado por `tools/dem.py`) |

## Dados

Relevo: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido no âmbito do COPERNICUS pela União Europeia e ESA.
