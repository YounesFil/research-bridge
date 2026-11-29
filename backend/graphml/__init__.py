"""Offline graph-intelligence jobs for ResearchBridge.

Precompute scripts that run over the citation graph and write their results
back to the database for the API to read. Currently this is PageRank influence
(`graphml.build`); the read side lives in app.repositories.graph_ml.
"""
