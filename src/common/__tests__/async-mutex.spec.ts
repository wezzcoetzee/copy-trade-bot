import { AsyncMutex } from "../async-mutex";

describe("AsyncMutex", () => {
  it("should_serialize_concurrent_tasks_so_they_never_overlap", async () => {
    const mutex = new AsyncMutex();
    let active = 0;
    let maxConcurrent = 0;

    const task = async () => {
      active += 1;
      maxConcurrent = Math.max(maxConcurrent, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    };

    await Promise.all([
      mutex.run(task),
      mutex.run(task),
      mutex.run(task),
    ]);

    expect(maxConcurrent).toBe(1);
  });

  it("should_preserve_execution_order", async () => {
    const mutex = new AsyncMutex();
    const order: number[] = [];

    await Promise.all([
      mutex.run(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push(1);
      }),
      mutex.run(async () => {
        order.push(2);
      }),
    ]);

    expect(order).toEqual([1, 2]);
  });

  it("should_return_task_result", async () => {
    const mutex = new AsyncMutex();

    const result = await mutex.run(async () => 42);

    expect(result).toBe(42);
  });

  it("should_continue_after_a_task_throws", async () => {
    const mutex = new AsyncMutex();

    await expect(
      mutex.run(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    const result = await mutex.run(async () => "ok");
    expect(result).toBe("ok");
  });

  it("should_not_start_next_task_until_previous_completes_even_after_failure", async () => {
    const mutex = new AsyncMutex();
    let active = 0;
    let maxConcurrent = 0;

    const failing = mutex.run(async () => {
      active += 1;
      maxConcurrent = Math.max(maxConcurrent, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      throw new Error("boom");
    });

    const succeeding = mutex.run(async () => {
      active += 1;
      maxConcurrent = Math.max(maxConcurrent, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    });

    await expect(failing).rejects.toThrow("boom");
    await succeeding;

    expect(maxConcurrent).toBe(1);
  });
});
