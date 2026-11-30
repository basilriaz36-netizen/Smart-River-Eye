"""LSTM that forecasts the next flood-extent percentage.

Inputs at each step are the extent so far, same-day rainfall, a 3-day rainfall
sum, and the sine of the day of year. Dropout stays on at inference so Monte
Carlo samples can form a confidence band.

This is an extent-percentage model. It does not forecast a river stage in meters.
"""

from __future__ import annotations

import torch
from torch import nn


class ExtentLSTM(nn.Module):
    def __init__(self, input_size: int = 4, hidden: int = 32, dropout: float = 0.3) -> None:
        super().__init__()
        self.lstm = nn.LSTM(input_size, hidden, num_layers=1, batch_first=True)
        self.drop = nn.Dropout(dropout)
        self.fc = nn.Linear(hidden, 1)
        self.dropout_p = dropout

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        output, _ = self.lstm(x)
        last = self.drop(output[:, -1, :])
        return self.fc(last).squeeze(-1)
