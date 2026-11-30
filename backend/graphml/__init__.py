"""Offline graph job for ResearchBridge.

`python -m graphml.build` recomputes PageRank by calling the stored procedure
sp_compute_pagerank (db/routines.sql); the read side is app.repositories.graph_ml.
"""
