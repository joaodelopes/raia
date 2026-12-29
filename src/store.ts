/**
 * Memória do browser (jogo gravado, língua, qualidade). Em páginas fechadas (navegação privada,
 * página dentro de outra) pode não existir ou recusar: nesse caso o jogo corre na mesma, sem gravar.
 */
export const store = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* sem memória */ } },
  remove(key: string) { try { localStorage.removeItem(key); } catch { /* sem memória */ } }
};
