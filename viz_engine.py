"""
CodeAlpha Data Visualizer — Backend Visualization Engine
Handles pandas data parsing, statistics computations, and high-fidelity Matplotlib/Seaborn plot generation.
"""

import io
import os
import pandas as pd
import numpy as np
import matplotlib
# Set non-interactive backend to avoid GUI window popup issues on threads
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns

# Configure premium style defaults for Matplotlib
plt.rcParams.update({
    "figure.facecolor": "#0d1117",  # Dark slate background
    "axes.facecolor": "#161b22",    # Panel background
    "text.color": "#e6edf3",
    "axes.labelcolor": "#e6edf3",
    "xtick.color": "#8b949e",
    "ytick.color": "#8b949e",
    "grid.color": "#30363d",
    "axes.edgecolor": "#30363d",
})

# Custom neon gradients for charts
PALETTES = {
    "neon_blue": ["#58a6ff", "#1f6feb", "#0d419d", "#101f30"],
    "cyberpunk": ["#ff007f", "#00f0ff", "#ffae00", "#7b2cbf"],
    "viridis": "viridis",
    "magma": "magma",
    "coolwarm": "coolwarm",
    "emerald": ["#39d353", "#2ea043", "#238636", "#161b22"],
}


def load_dataset(content: bytes, filename: str) -> pd.DataFrame:
    """Load dataset from raw bytes based on file format."""
    ext = os.path.splitext(filename)[1].lower()
    stream = io.BytesIO(content)

    if ext == ".csv":
        return pd.read_csv(stream)
    elif ext in (".xlsx", ".xls"):
        return pd.read_excel(stream)
    elif ext == ".json":
        return pd.read_json(stream)
    elif ext == ".tsv":
        return pd.read_csv(stream, sep="\t")
    else:
        # Fallback to CSV
        return pd.read_csv(stream)


def explore_structure(df: pd.DataFrame) -> dict:
    """Extract metadata, shapes, column types, and missing value counts."""
    rows, cols = df.shape
    columns_info = []

    for col in df.columns:
        null_count = int(df[col].isnull().sum())
        null_percentage = round((null_count / rows) * 100, 2) if rows > 0 else 0
        dtype = str(df[col].dtype)

        # Classify columns roughly
        if np.issubdtype(df[col].dtype, np.number):
            col_type = "numeric"
        elif isinstance(df[col].dtype, pd.DatetimeTZDtype) or np.issubdtype(df[col].dtype, np.datetime64):
            col_type = "datetime"
        else:
            col_type = "categorical"

        columns_info.append({
            "name": col,
            "type": col_type,
            "raw_type": dtype,
            "null_count": null_count,
            "null_percentage": null_percentage,
            "unique_count": int(df[col].nunique()),
        })

    return {
        "rows": rows,
        "columns_count": cols,
        "columns": columns_info,
        "memory_usage_kb": round(df.memory_usage(deep=True).sum() / 1024, 2),
    }


def descriptive_statistics(df: pd.DataFrame) -> dict:
    """Calculate descriptive statistics for both numeric and categorical columns."""
    stats = {}
    
    # Numeric stats
    numeric_cols = df.select_dtypes(include=[np.number]).columns
    for col in numeric_cols:
        col_series = df[col].dropna()
        if col_series.empty:
            continue
        stats[col] = {
            "type": "numeric",
            "count": int(col_series.count()),
            "mean": float(col_series.mean()),
            "std": float(col_series.std()) if len(col_series) > 1 else 0.0,
            "min": float(col_series.min()),
            "q25": float(col_series.quantile(0.25)),
            "median": float(col_series.median()),
            "q75": float(col_series.quantile(0.75)),
            "max": float(col_series.max()),
        }

    # Categorical stats
    categorical_cols = df.select_dtypes(exclude=[np.number]).columns
    for col in categorical_cols:
        col_series = df[col].dropna()
        if col_series.empty:
            continue
        vc = col_series.value_counts().head(10)
        stats[col] = {
            "type": "categorical",
            "count": int(col_series.count()),
            "unique": int(col_series.nunique()),
            "top": str(vc.index[0]) if not vc.empty else None,
            "top_freq": int(vc.values[0]) if not vc.empty else 0,
            "frequencies": {str(k): int(v) for k, v in vc.items()},
        }

    return stats


def correlation_matrix(df: pd.DataFrame) -> dict:
    """Calculate correlation matrix for numeric columns."""
    numeric_df = df.select_dtypes(include=[np.number])
    if numeric_df.shape[1] < 2:
        return {"columns": [], "matrix": []}

    corr = numeric_df.corr().replace({np.nan: None})
    return {
        "columns": list(corr.columns),
        "matrix": corr.values.tolist(),
    }


def generate_seaborn_plot(df: pd.DataFrame, plot_type: str, x_col: str | None = None, y_col: str | None = None, hue_col: str | None = None, palette_name: str = "cyberpunk") -> bytes:
    """Generate high-quality static plot using Seaborn/Matplotlib and return as PNG bytes."""
    plt.close("all")
    fig, ax = plt.subplots(figsize=(8, 5))
    
    # Resolve color palette
    palette = PALETTES.get(palette_name, "viridis")
    
    try:
        # Pre-process columns (dropna for plotting columns)
        plot_df = df.copy()
        cols_to_clean = [c for c in [x_col, y_col, hue_col] if c]
        if cols_to_clean:
            plot_df = plot_df.dropna(subset=cols_to_clean)

        if plot_type == "scatter":
            sns.scatterplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, ax=ax, s=70, alpha=0.8)
            ax.set_title(f"Scatter Plot: {y_col} vs {x_col}", fontsize=14, pad=15, weight="bold")
            
        elif plot_type == "line":
            sns.lineplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, ax=ax, linewidth=2.5)
            ax.set_title(f"Line Chart: {y_col} over {x_col}", fontsize=14, pad=15, weight="bold")

        elif plot_type == "bar":
            sns.barplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, ax=ax, errorbar=None, alpha=0.9)
            ax.set_title(f"Bar Chart: {y_col} by {x_col}", fontsize=14, pad=15, weight="bold")
            plt.xticks(rotation=45, ha="right")

        elif plot_type == "box":
            sns.boxplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, ax=ax)
            ax.set_title(f"Box Plot: {y_col or ''} distribution by {x_col or ''}", fontsize=14, pad=15, weight="bold")
            if x_col:
                plt.xticks(rotation=45, ha="right")

        elif plot_type == "violin":
            sns.violinplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, ax=ax, inner="quart")
            ax.set_title(f"Violin Plot: {y_col or ''} distribution by {x_col or ''}", fontsize=14, pad=15, weight="bold")
            if x_col:
                plt.xticks(rotation=45, ha="right")

        elif plot_type == "heatmap":
            numeric_df = plot_df.select_dtypes(include=[np.number])
            if numeric_df.empty:
                raise ValueError("No numeric columns found for correlation heatmap.")
            corr = numeric_df.corr()
            sns.heatmap(corr, annot=True, cmap=palette_name if isinstance(palette, str) else "coolwarm", fmt=".2f", ax=ax, square=True, linewidths=0.5)
            ax.set_title("Correlation Heatmap", fontsize=14, pad=15, weight="bold")

        elif plot_type == "jointplot":
            # Jointplot manages its own multi-axis Figure, so we handle it differently
            plt.close("all")  # Close the preset figure
            g = sns.jointplot(data=plot_df, x=x_col, y=y_col, hue=hue_col, palette=palette, kind="scatter", height=6)
            g.fig.patch.set_facecolor("#0d1117")
            for ax_sub in [g.ax_joint, g.ax_marg_x, g.ax_marg_y]:
                ax_sub.set_facecolor("#161b22")
                ax_sub.tick_params(colors="#8b949e")
                ax_sub.xaxis.label.set_color("#e6edf3")
                ax_sub.yaxis.label.set_color("#e6edf3")
            g.fig.suptitle(f"Joint Distribution: {y_col} & {x_col}", fontsize=12, weight="bold", y=1.02, color="#e6edf3")
            
            # Save the jointplot figure instead
            buf = io.BytesIO()
            g.fig.savefig(buf, format="png", bbox_inches="tight", dpi=120, facecolor=g.fig.get_facecolor(), edgecolor="none")
            buf.seek(0)
            return buf.getvalue()

        elif plot_type == "pairplot":
            # Pairplot manages its own Multi-axis grid
            plt.close("all")
            numeric_cols = plot_df.select_dtypes(include=[np.number]).columns
            # Limit columns to prevent massive overhead
            if len(numeric_cols) > 4:
                numeric_cols = numeric_cols[:4]
            g = sns.pairplot(plot_df, vars=numeric_cols, hue=hue_col, palette=palette, height=2.0)
            g.fig.patch.set_facecolor("#0d1117")
            for ax_sub in g.axes.flat:
                if ax_sub is not None:
                    ax_sub.set_facecolor("#161b22")
                    ax_sub.tick_params(colors="#8b949e")
                    ax_sub.xaxis.label.set_color("#e6edf3")
                    ax_sub.yaxis.label.set_color("#e6edf3")
            g.fig.suptitle("Pairplot Matrix", fontsize=14, weight="bold", y=1.02, color="#e6edf3")
            
            buf = io.BytesIO()
            g.savefig(buf, format="png", bbox_inches="tight", dpi=120, facecolor=g.fig.get_facecolor(), edgecolor="none")
            buf.seek(0)
            return buf.getvalue()

        else:
            raise ValueError(f"Unknown plot type: {plot_type}")

        # Final layout adjustments for standard plots
        plt.tight_layout()
        
        # Legend styling if legend exists
        legend = ax.get_legend()
        if legend:
            legend.get_frame().set_facecolor("#161b22")
            legend.get_frame().set_edgecolor("#30363d")
            for text in legend.get_texts():
                text.set_color("#e6edf3")

        buf = io.BytesIO()
        plt.savefig(buf, format="png", dpi=120, facecolor=fig.get_facecolor(), edgecolor="none")
        buf.seek(0)
        return buf.getvalue()

    finally:
        plt.close("all")
