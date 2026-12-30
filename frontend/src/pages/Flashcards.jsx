import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { useSystem } from "../context/SystemContext";
import DocumentScopePicker from "../components/DocumentScopePicker";
import ModelPickerBar from "../components/ModelPickerBar";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";

export default function Flashcards() {
  const { activeProvider, selectedModel } = useSystem();

  const [decks, setDecks] = useState([]);
  const [activeDeck, setActiveDeck] = useState(null);
  const [filter, setFilter] = useState("all"); // all | needs_revision | known
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [topic, setTopic] = useState("");
  const [cardCount, setCardCount] = useState(6);
  const [selectedDocIds, setSelectedDocIds] = useState([]);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const loadDecks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await emberApi.getFlashcardDecks();
      setDecks(data);
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load flashcard decks."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDecks();
  }, [loadDecks]);

  const openDeck = async (id) => {
    setErrorMsg(null);
    setFlipped(false);
    setCardIndex(0);
    setFilter("all");
    try {
      const detail = await emberApi.getFlashcardDeck(id);
      setActiveDeck(detail);
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to open deck.") });
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!topic.trim() || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const created = await emberApi.generateFlashcardDeck({
        topic: topic.trim(),
        card_count: Number(cardCount),
        document_ids: selectedDocIds.length ? selectedDocIds : null,
        provider: activeProvider || null,
        model: selectedModel || null,
      });
      setActiveDeck(created);
      setCardIndex(0);
      setFlipped(false);
      setFilter("all");
      setTopic("");
      loadDecks();
      setToast({ type: "success", message: `Created deck "${created.title}" (${created.card_count} cards).` });
    } catch (err) {
      const msg = extractApiError(err, "Failed to generate flashcards.");
      setErrorMsg(msg);
      setToast({ type: "error", message: msg });
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteDeck = async (e, id) => {
    e.stopPropagation();
    try {
      await emberApi.deleteFlashcardDeck(id);
      setDecks((prev) => prev.filter((d) => d.id !== id));
      if (activeDeck?.id === id) setActiveDeck(null);
      setToast({ type: "success", message: "Deck deleted." });
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to delete deck.") });
    }
  };

  const filteredCards = activeDeck
    ? activeDeck.cards.filter((c) => (filter === "all" ? true : c.status === filter))
    : [];
  const safeIndex = filteredCards.length ? Math.min(cardIndex, filteredCards.length - 1) : 0;
  const currentCard = filteredCards[safeIndex] || null;

  const handleSetStatus = async (status) => {
    if (!currentCard || !activeDeck) return;
    try {
      const updated = await emberApi.updateFlashcardStatus(currentCard.id, status);
      const nextCards = activeDeck.cards.map((c) => (c.id === updated.id ? updated : c));
      const known = nextCards.filter((c) => c.status === "known").length;
      setActiveDeck({
        ...activeDeck,
        cards: nextCards,
        known_count: known,
        needs_revision_count: nextCards.length - known,
      });
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id
            ? { ...d, known_count: known, needs_revision_count: nextCards.length - known }
            : d
        )
      );
      setFlipped(false);
      if (safeIndex < filteredCards.length - 1) setCardIndex((i) => i + 1);
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to update card status.") });
    }
  };

  const goPrev = () => {
    setFlipped(false);
    setCardIndex((i) => Math.max(0, i - 1));
  };
  const goNext = () => {
    setFlipped(false);
    setCardIndex((i) => Math.min(filteredCards.length - 1, i + 1));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <form onSubmit={handleGenerate} className="ember-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Interactive Flashcards
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Generate topic-based decks, flip cards to test recall, and track Known vs Needs Revision progress.
            </p>
          </div>
          <ModelPickerBar disabled={generating} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Flashcard topic (e.g., SQL Normalization, OSI Model, Derivatives)..."
            className="md:col-span-7 rounded-lg px-3.5 py-2.5 text-sm ember-input"
          />

          <select
            value={cardCount}
            onChange={(e) => setCardCount(Number(e.target.value))}
            className="md:col-span-3 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Number of cards"
          >
            <option value={5}>5 Cards</option>
            <option value={6}>6 Cards</option>
            <option value={8}>8 Cards</option>
            <option value={12}>12 Cards</option>
          </select>

          <button
            type="submit"
            disabled={!topic.trim() || generating}
            className="md:col-span-2 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm ember-btn-primary"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {generating ? "Building..." : "Generate"}
          </button>
        </div>

        <DocumentScopePicker selectedIds={selectedDocIds} onChange={setSelectedDocIds} />

        {errorMsg && (
          <div
            className="flex items-start gap-2 rounded-lg px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--status-err-bg)",
              border: "1px solid rgba(239, 68, 68, 0.28)",
              color: "var(--text-primary)",
            }}
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 ember-card rounded-xl p-4 space-y-2 h-fit">
          <h3 className="text-xs font-semibold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
            Topic Decks ({decks.length})
          </h3>
          {loading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading decks...
            </p>
          ) : decks.length === 0 ? (
            <p className="text-xs py-6 px-2 text-center" style={{ color: "var(--text-muted)" }}>
              Generate your first flashcard deck above.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
              {decks.map((deck) => {
                const active = activeDeck?.id === deck.id;
                const pct = deck.card_count ? Math.round((deck.known_count / deck.card_count) * 100) : 0;
                return (
                  <div
                    key={deck.id}
                    onClick={() => openDeck(deck.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && openDeck(deck.id)}
                    className="group rounded-lg p-3 cursor-pointer space-y-2 transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-primary)",
                      border: `1px solid ${active ? "var(--accent-border)" : "var(--border-subtle)"}`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="text-xs font-semibold truncate"
                          style={{ color: active ? "var(--accent-amber)" : "var(--text-primary)" }}
                        >
                          {deck.title}
                        </div>
                        <div className="mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {deck.known_count}/{deck.card_count} known ({pct}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteDeck(e, deck.id)}
                        className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded shrink-0"
                        style={{ color: "var(--text-muted)" }}
                        aria-label="Delete deck"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-secondary)" }}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: "var(--accent-amber)" }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 ember-card rounded-xl p-5 sm:p-6 min-h-[380px] flex flex-col justify-between gap-5">
          {!activeDeck ? (
            <div className="flex-1 flex flex-col items-center justify-center py-16 text-center space-y-2">
              <Layers size={24} style={{ color: "var(--text-muted)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                Select or create a flashcard deck
              </p>
              <p className="text-xs max-w-sm" style={{ color: "var(--text-secondary)" }}>
                Click any card to flip between question and answer and track what needs revision.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {activeDeck.title}
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {activeDeck.known_count} known · {activeDeck.needs_revision_count} need revision
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {[
                    { id: "all", label: `All (${activeDeck.card_count})` },
                    { id: "needs_revision", label: `Revise (${activeDeck.needs_revision_count})` },
                    { id: "known", label: `Known (${activeDeck.known_count})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setFilter(tab.id);
                        setCardIndex(0);
                        setFlipped(false);
                      }}
                      className="rounded-lg px-2.5 py-1 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: filter === tab.id ? "var(--accent-soft)" : "var(--bg-primary)",
                        color: filter === tab.id ? "var(--accent-amber)" : "var(--text-secondary)",
                        border: `1px solid ${filter === tab.id ? "var(--accent-border)" : "var(--border-subtle)"}`,
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {!currentCard ? (
                <div className="py-16 text-center text-sm" style={{ color: "var(--text-muted)" }}>
                  No cards match the selected filter.
                </div>
              ) : (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setFlipped((prev) => !prev)}
                    className="w-full min-h-[220px] rounded-2xl p-8 flex flex-col items-center justify-center text-center space-y-3 transition-colors"
                    style={{
                      backgroundColor: flipped ? "var(--accent-soft)" : "var(--bg-primary)",
                      border: `1px solid ${flipped ? "var(--accent-border)" : "var(--border-strong)"}`,
                    }}
                  >
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                      <span style={{ color: flipped ? "var(--accent-amber)" : "var(--text-muted)" }}>
                        {flipped ? "Answer" : "Question"} · Card {safeIndex + 1} of {filteredCards.length}
                      </span>
                      <StatusBadge
                        tone={currentCard.status === "known" ? "ok" : "warn"}
                        label={currentCard.status === "known" ? "Known" : "Needs Revision"}
                        dot={false}
                      />
                    </div>
                    <p className="text-base sm:text-lg font-medium leading-relaxed max-w-xl" style={{ color: "var(--text-primary)" }}>
                      {flipped ? currentCard.answer : currentCard.question}
                    </p>
                    {!flipped && currentCard.hint && (
                      <p className="text-xs italic" style={{ color: "var(--text-muted)" }}>
                        Hint: {currentCard.hint}
                      </p>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-[11px] pt-2" style={{ color: "var(--text-muted)" }}>
                      <RotateCw size={12} /> Click card to flip
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={goPrev}
                        disabled={safeIndex === 0}
                        className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium ember-btn-secondary disabled:opacity-40"
                      >
                        <ChevronLeft size={14} /> Prev
                      </button>
                      <button
                        type="button"
                        onClick={goNext}
                        disabled={safeIndex >= filteredCards.length - 1}
                        className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium ember-btn-secondary disabled:opacity-40"
                      >
                        Next <ChevronRight size={14} />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSetStatus("needs_revision")}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ember-btn-secondary"
                        style={{ color: "var(--status-warn)" }}
                      >
                        <RotateCw size={13} /> Needs Revision
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetStatus("known")}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs ember-btn-primary"
                      >
                        <Check size={14} /> Mark Known
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
