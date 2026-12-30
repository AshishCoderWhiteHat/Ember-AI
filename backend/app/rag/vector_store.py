"""Persistent ChromaDB vector store for EMBER Document Intelligence."""

from pathlib import Path

import chromadb

from app.core.config import CHROMA_DIR
from app.prompts.rag_prompts import RetrievedContext
from app.rag.chunker import DocumentChunk

DEFAULT_COLLECTION_NAME = "ember_documents"


class ChromaVectorStore:
    """Wraps a local persistent ChromaDB collection using cosine similarity."""

    def __init__(
        self,
        persist_dir: Path | None = None,
        collection_name: str = DEFAULT_COLLECTION_NAME,
    ):
        target_dir = persist_dir or CHROMA_DIR
        target_dir.mkdir(parents=True, exist_ok=True)
        self.client = chromadb.PersistentClient(path=str(target_dir))
        self.collection = self.client.get_or_create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def add_document_chunks(
        self,
        *,
        document_id: int,
        filename: str,
        file_type: str,
        chunks: list[DocumentChunk],
        embeddings: list[list[float]],
    ) -> None:
        if not chunks:
            return
        ids = [f"doc_{document_id}_chunk_{chunk.chunk_index}" for chunk in chunks]
        documents = [chunk.text for chunk in chunks]
        metadatas = [
            {
                "document_id": int(document_id),
                "filename": filename,
                "file_type": file_type,
                "unit_label": chunk.unit_label,
                "unit_number": int(chunk.unit_number),
                "chunk_index": int(chunk.chunk_index),
            }
            for chunk in chunks
        ]
        self.collection.upsert(
            ids=ids,
            documents=documents,
            embeddings=embeddings,
            metadatas=metadatas,
        )

    def query(
        self,
        *,
        query_embedding: list[float],
        top_k: int = 5,
        document_ids: list[int] | None = None,
    ) -> list[RetrievedContext]:
        total = self.collection.count()
        if total == 0:
            return []

        where_filter = None
        if document_ids:
            cleaned_ids = [int(i) for i in document_ids]
            if len(cleaned_ids) == 1:
                where_filter = {"document_id": cleaned_ids[0]}
            else:
                where_filter = {"document_id": {"$in": cleaned_ids}}

        n_results = min(top_k, total)
        raw = self.collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        dists = (raw.get("distances") or [[]])[0]

        results: list[RetrievedContext] = []
        for text, meta, distance in zip(docs, metas, dists):
            if not text or not meta:
                continue
            # Chroma cosine distance is in [0, 2]; convert to similarity in [-1, 1].
            similarity = max(0.0, min(1.0, 1.0 - float(distance)))
            results.append(
                RetrievedContext(
                    document_id=int(meta["document_id"]),
                    filename=str(meta["filename"]),
                    file_type=str(meta["file_type"]),
                    unit_label=str(meta["unit_label"]),
                    unit_number=int(meta["unit_number"]),
                    chunk_index=int(meta["chunk_index"]),
                    score=similarity,
                    text=text,
                )
            )
        return results

    def delete_document(self, document_id: int) -> None:
        self.collection.delete(where={"document_id": int(document_id)})

    def count_chunks(self) -> int:
        return int(self.collection.count())
