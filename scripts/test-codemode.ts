import { mastra, mastraReady } from '../src/mastra';
import { neo4jMcpClient } from '../src/mcp/clients/neo4j-client';
import { graphitiMcpClient } from '../src/mcp/clients/graphiti-client';
import { initProject } from '../src/local/store';

// Initialize MCP clients before tests
neo4jMcpClient.connect().catch(() => {});
graphitiMcpClient.connect().catch(() => {});

// Wait for plugins to load
async function waitForPlugins(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 1000));
}

async function testCodeMode() {
  initProject(process.cwd());
  await mastraReady;
  
  console.log('🧪 Testing BLATHER Code Mode...');
  
  const codemode = (mastra as any).tools?.codemode;
  
  if (!codemode) {
    console.error('❌ codemode tool not found');
    console.log('Available tools:', Object.keys((mastra as any).tools || {}));
    return;
  }

  const execute = async (code: string, input?: any) => {
    const result = await codemode.execute({ code, input });
    return result;
  };

  // Test 1: Read work queue (local tool)
  console.log('\n📖 Test 1: Read work queue');
  try {
    const result = await execute(`
      const queue = await blather.tools.readWorkQueue({});
      return { 
        project: queue.project, 
        state: queue.state, 
        rowsCount: queue.rows?.length 
      };
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  // Test 2: Calculate WSJF (local tool)
  console.log('\n🧮 Test 2: Calculate WSJF');
  try {
    const result = await execute(`
      return await blather.tools.calculateWsjf({
        userBusinessValue: 8,
        timeCriticality: 7,
        riskReduction: 6,
        jobSize: 3
      });
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  // Test 3: Select next row (local tool)
  console.log('\n🎯 Test 3: Select next row');
  try {
    const result = await execute(`
      const queue = await blather.tools.readWorkQueue({});
      return await blather.tools.selectNextRow({ queue });
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  // Test 4: Obsidian read (local tool) - fixed to handle content properly
  console.log('\n📝 Test 4: Read Obsidian index');
  try {
    const result = await execute(`
      const result = await blather.tools.readObsidianFile({ path: 'Obsidian/00-BLATHER-индекс.md' });
      return { length: result.content?.length || 0, preview: result.content?.slice?.(0, 200) || String(result.content).slice(0, 200) };
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  // Test 5: Neo4j connection (MCP client)
  console.log('\n🔗 Test 5: Neo4j connection');
  try {
    const result = await execute(`
      return await blather.tools.neo4j.verifyConnection({});
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error (expected if Neo4j not running):', e.message);
  }

  // Test 6: Graphiti connection (MCP client)
  console.log('\n🔗 Test 6: Graphiti connection');
  try {
    const result = await execute(`
      return await blather.tools.graphiti.verifyConnection({});
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error (expected if Graphiti not running):', e.message);
  }

  // Test 7: Generate report header (local tool - brand)
  console.log('\n📄 Test 7: Generate report header');
  try {
    const result = await execute(`
      return await blather.tools.formatHtmlReport({ 
        title: 'Test Report', 
        subtitle: 'Code Mode Test',
        sections: [{ heading: 'Test', content: 'Content' }]
      });
    `);
    console.log('✅ Result length:', result?.html?.length || 0);
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  // Test 8: Create project (MCP server tool)
  console.log('\n🆕 Test 8: Create project (MCP server)');
  try {
    const result = await execute(`
      const project = await blather.tools.project.createProject({
        name: 'Test Project',
        description: 'A test project for BLATHER',
        materials: [
          { type: 'text', content: 'Test material content', source: 'user' }
        ],
        constraints: { maxRoles: 8, maxRounds: 4, maxTokens: 6000 }
      });
      return project;
    `);
    console.log('✅ Result:', JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('❌ Error:', e.message);
  }

  console.log('\n✨ BLATHER Code Mode tests completed');
}

testCodeMode().catch(console.error);
