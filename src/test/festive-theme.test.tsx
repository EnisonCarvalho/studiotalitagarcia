import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ theme: "original", update: vi.fn(), error: false, event: undefined as (() => void) | undefined, status: undefined as ((s: string) => void) | undefined, remove: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({ data: { festive_theme: mock.theme }, error: null }) }) }),
    update: (fields: { festive_theme: string }) => {
      mock.update(fields);
      return { eq: () => ({ select: () => ({ single: async () => {
        if (mock.error) return { data: null, error: { message: "denied" } };
        mock.theme = fields.festive_theme;
        return { data: fields, error: null };
      } }) }) };
    },
  }),
  channel: () => {
    const channel = { on: (_type: string, _filter: unknown, fn: () => void) => { mock.event = fn; return channel; }, subscribe: (fn: (s: string) => void) => { mock.status = fn; return channel; } };
    return channel;
  },
  removeChannel: mock.remove,
} }));
import { festiveTheme, themeQueryKey, useFestiveTheme } from "@/lib/festive-theme";
import { FestiveThemesForm } from "@/components/admin/schedule-tabs";

beforeEach(() => { mock.theme = "original"; mock.error = false; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><FestiveThemesForm /></QueryClientProvider>);
  return qc;
}
describe("controle dos temas festivos", () => {
  it("mantém Original como padrão e rejeita valores desconhecidos", () => {
    expect(festiveTheme(undefined)).toBe("original");
    expect(festiveTheme("futuro")).toBe("original");
    expect(festiveTheme("christmas")).toBe("christmas");
  });
  it("ativa Natalino e volta ao Original salvando somente o tema", async () => {
    const qc = show();
    const select = await screen.findByRole("combobox", { name: "Tema da página inicial" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue("original");
    fireEvent.change(select, { target: { value: "christmas" } });
    await waitFor(() => expect(select).toHaveValue("christmas"));
    expect(mock.update).toHaveBeenLastCalledWith({ festive_theme: "christmas" });
    expect(qc.getQueryData(themeQueryKey)).toBe("christmas");
    fireEvent.change(select, { target: { value: "original" } });
    await waitFor(() => expect(select).toHaveValue("original"));
    expect(mock.update).toHaveBeenLastCalledWith({ festive_theme: "original" });
  });
  it("não troca a seleção quando a gravação é recusada", async () => {
    show();
    const select = await screen.findByRole("combobox", { name: "Tema da página inicial" });
    await waitFor(() => expect(select).toBeEnabled());
    mock.error = true;
    fireEvent.change(select, { target: { value: "christmas" } });
    await waitFor(() => expect(mock.update).toHaveBeenCalled());
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue("original");
  });
  it("atualiza por evento sem confiar no conteúdo e remove a assinatura", async () => {
    vi.useFakeTimers();
    const qc = new QueryClient();
    qc.setQueryData(themeQueryKey, "original");
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    function Viewer() { useFestiveTheme(); return null; }
    const view = render(<QueryClientProvider client={qc}><Viewer /></QueryClientProvider>);
    await act(async () => { mock.event?.(); mock.event?.(); vi.advanceTimersByTime(100); });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: themeQueryKey });
    await act(async () => { vi.advanceTimersByTime(60000); });
    expect(invalidate).toHaveBeenCalledTimes(1);
    await act(async () => { mock.status?.("SUBSCRIBED"); mock.status?.("SUBSCRIBED"); vi.advanceTimersByTime(100); });
    expect(invalidate).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(mock.remove).toHaveBeenCalledTimes(1);
  });
});