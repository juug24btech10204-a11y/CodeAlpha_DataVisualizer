"""
CodeAlpha Data Visualizer — FastAPI Server
API endpoints for uploading files, serving sample datasets, running cleaning routines, and generating seaborn plots.
"""

import os
import uuid
import json
import io
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd

import viz_engine

app = FastAPI(
    title="CodeAlpha Data Visualizer API",
    description="Interactive and Automated Data Visualization Server",
    version="1.0.0",
)

# Enable CORS for local cross-origin connections if needed
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session-like data storage
DATASETS: dict[str, pd.DataFrame] = {}
ACTIVE_ID: str | None = None
SAMPLE_DIR = os.path.join(os.path.dirname(__file__), "sample_datasets")


def _get_df(dataset_id: str | None = None) -> pd.DataFrame:
    target = dataset_id or ACTIVE_ID
    if not target or target not in DATASETS:
        raise HTTPException(status_code=400, detail="No active dataset selected. Upload a file or load a sample first.")
    return DATASETS[target]


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    global ACTIVE_ID
    content = await file.read()
    try:
        df = viz_engine.load_dataset(content, file.filename)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse file: {e}")

    did = str(uuid.uuid4())
    DATASETS[did] = df
    ACTIVE_ID = did

    profile = viz_engine.explore_structure(df)
    return {
        "dataset_id": did,
        "filename": file.filename,
        "columns": [c["name"] for c in profile["columns"]],
        "numeric_columns": [c["name"] for c in profile["columns"] if c["type"] == "numeric"],
        "categorical_columns": [c["name"] for c in profile["columns"] if c["type"] == "categorical"],
        "profile": profile,
    }


@app.get("/api/samples")
async def list_samples():
    """List pre-packaged sample files."""
    if not os.path.isdir(SAMPLE_DIR):
        return {"samples": []}
    files = [f for f in os.listdir(SAMPLE_DIR) if f.endswith((".csv", ".xlsx", ".json", ".tsv"))]
    return {"samples": files}


@app.post("/api/load-sample")
async def load_sample(filename: str = Form(...)):
    global ACTIVE_ID
    if os.path.basename(filename) != filename:
        raise HTTPException(status_code=400, detail="Invalid sample filename.")
    path = os.path.join(SAMPLE_DIR, filename)
    if not os.path.isfile(path) or not filename.endswith((".csv", ".xlsx", ".json", ".tsv")):
        raise HTTPException(status_code=404, detail="Sample dataset not found.")
    
    try:
        with open(path, "rb") as f:
            content = f.read()
        df = viz_engine.load_dataset(content, filename)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to load sample: {e}")

    did = str(uuid.uuid4())
    DATASETS[did] = df
    ACTIVE_ID = did

    profile = viz_engine.explore_structure(df)
    return {
        "dataset_id": did,
        "filename": filename,
        "columns": [c["name"] for c in profile["columns"]],
        "numeric_columns": [c["name"] for c in profile["columns"] if c["type"] == "numeric"],
        "categorical_columns": [c["name"] for c in profile["columns"] if c["type"] == "categorical"],
        "profile": profile,
    }


@app.get("/api/overview")
async def overview(dataset_id: str = Query(None)):
    """Get metadata summary of the dataset."""
    return viz_engine.explore_structure(_get_df(dataset_id))


@app.get("/api/stats")
async def stats(dataset_id: str = Query(None)):
    """Get descriptive statistics (means, counts, categories frequency)."""
    return viz_engine.descriptive_statistics(_get_df(dataset_id))


@app.get("/api/correlations")
async def correlations(dataset_id: str = Query(None)):
    """Get numeric columns correlation matrix."""
    return viz_engine.correlation_matrix(_get_df(dataset_id))


@app.get("/api/column-data")
async def column_data(columns: str = Query(...), dataset_id: str = Query(None)):
    """Fetch raw array of values for columns (used for JS interactive charting)."""
    df = _get_df(dataset_id)
    cols = [c.strip() for c in columns.split(",") if c.strip()]
    missing = [c for c in cols if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Columns not found: {missing}")

    sub = df[cols].copy()
    # Safely convert to native JSON serializable types
    for col in sub.columns:
        if sub[col].dtype == object or isinstance(sub[col].dtype, pd.CategoricalDtype):
            sub[col] = sub[col].astype(str).replace({"nan": None, "None": None, "<NA>": None})
    sub = sub.where(pd.notnull(sub), None)
    return sub.to_dict(orient="list")


@app.get("/api/seaborn-plot")
async def seaborn_plot(
    plot_type: str = Query(...),
    x_col: str = Query(None),
    y_col: str = Query(None),
    hue_col: str = Query(None),
    palette: str = Query("cyberpunk"),
    dataset_id: str = Query(None),
):
    """Generate and stream a Seaborn visualization image."""
    df = _get_df(dataset_id)
    
    # Check parameters
    if plot_type not in ("pairplot", "heatmap") and not x_col:
        raise HTTPException(status_code=400, detail="X column parameter is required for this plot type.")

    try:
        img_bytes = viz_engine.generate_seaborn_plot(
            df=df,
            plot_type=plot_type,
            x_col=x_col,
            y_col=y_col,
            hue_col=hue_col,
            palette_name=palette,
        )
        return StreamingResponse(io.BytesIO(img_bytes), media_type="image/png")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to generate plot: {e}")


@app.post("/api/clean")
async def clean(
    operation: str = Form(...),  # e.g., 'fill_na', 'drop_column', 'drop_duplicates'
    column: str = Form(None),
    method: str = Form(None),     # e.g., 'mean', 'median', 'mode', 'custom'
    value: str = Form(None),      # value for custom fill
    dataset_id: str = Form(None),
):
    """Execute basic data cleaning operations on the active dataset."""
    global DATASETS
    target = dataset_id or ACTIVE_ID
    if not target or target not in DATASETS:
        raise HTTPException(status_code=400, detail="No active dataset.")

    df = DATASETS[target].copy()

    try:
        if operation == "fill_na":
            if not column:
                raise HTTPException(status_code=400, detail="Column parameter required.")
            if method == "mean":
                df[column] = df[column].fillna(df[column].mean())
            elif method == "median":
                df[column] = df[column].fillna(df[column].median())
            elif method == "mode":
                df[column] = df[column].fillna(df[column].mode()[0] if not df[column].mode().empty else None)
            elif method == "custom":
                df[column] = df[column].fillna(value)
            else:
                raise HTTPException(status_code=400, detail="Unsupported NA fill method.")
        
        elif operation == "drop_column":
            if not column:
                raise HTTPException(status_code=400, detail="Column parameter required.")
            df = df.drop(columns=[column])

        elif operation == "drop_duplicates":
            df = df.drop_duplicates()

        else:
            raise HTTPException(status_code=400, detail=f"Unsupported cleaning operation: {operation}")

        # Update in memory
        DATASETS[target] = df
        profile = viz_engine.explore_structure(df)
        return {
            "success": True,
            "columns": [c["name"] for c in profile["columns"]],
            "numeric_columns": [c["name"] for c in profile["columns"] if c["type"] == "numeric"],
            "categorical_columns": [c["name"] for c in profile["columns"] if c["type"] == "categorical"],
            "profile": profile,
        }

    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Cleaning failed: {e}")


# ── Mount Static Frontend ───────────────────────────────────────────────────
static_path = os.path.join(os.path.dirname(__file__), "static")
if os.path.exists(static_path):
    app.mount("/", StaticFiles(directory=static_path, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    os.makedirs(SAMPLE_DIR, exist_ok=True)
    uvicorn.run("app:app", host="127.0.0.1", port=8002, reload=True)
