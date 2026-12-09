"""
Delhi Metro Seed Data Definition
Re-exports complete Delhi-NCR dataset from metro_network_data.py.
"""

from metro_network_data import STATIONS, RAW_SEGMENTS, PRESETS

__all__ = ["STATIONS", "RAW_SEGMENTS", "PRESETS"]
